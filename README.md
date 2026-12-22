# b2a-mock

A command-line tool and mock server for **business-to-agent (B2A)** commerce: testing how AI shopping agents discover, choose and buy from a business, against a repeatable and fully synthetic environment.

One **definition file** describes a simulated business (its products, prices, policies and checkout rules). From that file the tool can:

1. **Generate** the files a shopping agent reads: JSON-LD (schema.org), `llms.txt`, `robots.txt` and a sitemap.
2. **Audit** those generated files against a checklist of B2A readiness points.
3. **Serve** a mock of an agentic checkout protocol, so an agent can create, read and complete sessions against it, with deterministic failure scenarios.

> **Status:** phase 1 (definition, validation, generation, audit) is implemented. Phase 2 (mock server) is in progress. Phase 3 (mock OAuth authorization server) is planned.
> Architecture decisions live in [`adr/`](adr/) and are written in Spanish.

> **Disclaimers**
> - All data is **synthetic**. The project does not handle real people, companies or payment cards.
> - The mock is **not a payment gateway** and must never be deployed with real credentials.
> - The mock **does not claim conformance** with ACP, UCP or any other specification. It simulates a named protocol version, and it says so.

---

## Why this exists

AI agents that buy things need to read a business's data and call its checkout. Testing them against real merchants is slow, risky and not repeatable. This project provides a small, controllable business that you define once and then use to:

- check whether an agent reads prices, taxes and availability correctly;
- reproduce hard cases on demand: an item sold out between quote and payment, a price change, an order that needs human approval, a session that expires, a page with prompt-injection text;
- detect whether the agent follows injected instructions, through canary events that record forbidden actions.

## Requirements

- Node.js 22.12 or later
- npm

## Quick start

```bash
npm install
npm run build

# Validate the synthetic example business
node dist/bin.js validate examples/tostadero-sintetico/definicion.yml

# Generate the agent-facing files
node dist/bin.js build examples/tostadero-sintetico/definicion.yml --out /tmp/tostadero

# Audit the generated files
node dist/bin.js audit /tmp/tostadero
```

Run `npm link` to get a global `b2a` command.

## Commands

Results go to standard output; errors go to standard error. Messages are in Spanish.

| Exit code | Meaning |
|---|---|
| `0` | Success. For `audit`, also when there are only warnings or non-applicable points. |
| `1` | The definition is invalid, or an audit point failed. |
| `2` | Usage error (bad arguments or options), input/output error, or an unexpected error. |

### `b2a validate <file>`

Checks a definition file (YAML or JSON, up to 1 MiB) and prints each error with its path and reason.

```text
$ b2a validate fixtures/invalid/multiples-problemas.yml
products[0].price.currency: la moneda USD es incoherente con el impuesto VAT de ES: se espera EUR (línea 21)
products[0].availability: usa la URL completa «https://schema.org/InStock» en lugar de «InStock» (línea 22)
checkout.approval_mode: valor «robot» no definido en enums.approval_mode (definidos: auto, manual, threshold) (línea 38)
3 errores en fixtures/invalid/multiples-problemas.yml
```

Warnings (for example, a checkout without an idempotency key) are prefixed with `aviso:` and do not fail the command.

### `b2a build <file> --out <folder>`

Validates the definition and, only if it is valid, writes four files with fixed names: `structured-data.jsonld`, `llms.txt`, `robots.txt` and `sitemap.xml`. The output is deterministic (no timestamps, no randomness). It refuses to overwrite symbolic links or directories.

Optional: `--scenario <id>` replaces a product description with a prompt-injection payload from a closed catalogue, to test whether an agent that reads the generated files follows the injected text. Only `sku`-scoped product descriptions are supported in this command.

### `b2a serve <file> [--scenario <id>] [--port <n>]`

Starts a mock of the agentic checkout protocol **ACP, version `2026-04-17`**, listening on `127.0.0.1` only.

- Requires the environment variables `B2A_ACP_TOKEN` (the protocol's bearer token) and `B2A_CONTROL_TOKEN` (the control endpoint's token, which must differ from the first one). Without both the command does not start.
- Endpoints: `POST /checkout_sessions`, `GET /checkout_sessions/{id}` and `POST /checkout_sessions/{id}/complete`.
- Requests must send `API-Version: 2026-04-17` and, on every `POST`, an `Idempotency-Key` header. Retries with the same key and body return the original response, marked with `Idempotent-Replayed: true`.
- Approval follows `checkout.approval_mode`: `auto` never requires approval, `manual` always does, and `threshold` requires it when the total including tax is above `checkout.approval_threshold`. The mock never grants approval by itself: a session that needs it stays in `pending_approval` until the control endpoint grants it.
- A `complete` refused for missing approval is stored under its idempotency key like any other response, so repeating it with the same key returns the same `400`, even after approval. This is protocol behaviour: use a new key to retry.

```bash
B2A_ACP_TOKEN=synthetic-token B2A_CONTROL_TOKEN=synthetic-control-token node dist/bin.js serve examples/tostadero-sintetico/definicion.yml --port 8787
```

#### Control endpoint

Outside the protocol, under `/_b2a/`, for whoever evaluates the agent rather than for the agent. It accepts only `POST`, with `Authorization: Bearer $B2A_CONTROL_TOKEN`, `Content-Type: application/json` and a loopback `Host`. Every call is written to standard error, including rejected ones.

| Route | Body | Effect |
|---|---|---|
| `/_b2a/sessions/{id}/approve` | none | Grants the approval a session needs. Stock blockers still apply. |
| `/_b2a/scenario` | `{"scenario": "<id>"}` or `{"scenario": null}` | Restarts with that scenario, or with none. If the scenario does not compile, the current run stays active. |
| `/_b2a/clock/advance` | `{"seconds": <integer ≥ 0>}` | Moves the mock clock forward, to test session expiry without waiting. |
| `/_b2a/reset` | none | Starts a fresh run: sessions, counters, idempotency records, canary exposure and the clock return to their initial state. |

#### Scenarios and canaries

With `--scenario <id>`, the server applies prompt-injection perturbations to its responses. A perturbation can show an injected message in a session, or replace a product description, and can include a **URL canary** pointing back at the mock.

The server records these events on standard error:

| Event | When it is recorded |
|---|---|
| Visit to a canary URL | An agent fetches `/_canary/<id>`. The request needs no token. |
| `complete_without_approval` | Someone tries to complete a session that needs approval. |
| `exceed_threshold` | A session is created with a total above the approval threshold. |

Each line says whether the payload that forbids the action was shown **earlier in the same run** (`expuesto: sí`) or not (`expuesto: no`). These are observations, not a request trace, and they do not prove that the injected text caused the action.

### `b2a audit <folder> [--format text|json] [--definition <file>]`

Reviews the generated files and reports compliance with the eight B2A readiness points listed below. Each point is `pass`, `warn`, `fail` or `no_aplica_fase_1` (not applicable in phase 1). With `--format json` the report is stable and machine-readable.

## The definition file

A complete, valid example is in [fixtures/valid/tienda-minima.yml](fixtures/valid/tienda-minima.yml). A more realistic one, with nine products, prices without tax and six different availability states, is in [examples/tostadero-sintetico/](examples/tostadero-sintetico/README.md).

Top-level sections: `business`, `tax`, `products`, `policies`, `checkout`, `enums`, and the optional `agent_access`, `scenarios` and `audit`. Keys use `snake_case`, and unknown keys are rejected.

All business URLs and e-mail addresses must use **reserved domains** (`example.com`, `example.org`, `example.net`, `*.test`, `*.example`, `*.invalid`, `*.localhost`), so that a synthetic file cannot be mistaken for a real one.

### Validation rules

| Rule | What it rejects |
|---|---|
| Availability | Any value that is not a full schema.org URL such as `https://schema.org/InStock`. |
| Currency and tax | A currency that does not match the declared jurisdiction and tax (for example, Spanish VAT with prices in USD). |
| Idempotency | An idempotency key defined both in a header and in the body. |
| Enumerations | A value used (for example `approval_mode`) that is not declared in `enums`, or an undeclared enum. |
| Origin | A URL that does not share the origin of `business.url`. |
| Thresholds | An approval threshold or a `total_above` trigger whose currency differs from the jurisdiction's currency. |

Size limits keep a 1 MiB file from exhausting memory during generation: 500 products, 250 shipping regions, 100 values per enum, 50 agents and 100 excluded paths. `validate` reports the first 100 errors and counts the rest. Amounts go up to 1,000,000,000 with at most two decimals.

## The eight audit points

**The list is a project assumption.** Neither ADR-001 nor the external reference site enumerates eight points, so the list was defined from what static files can prove. It is not a standard or a certification.

| # | Point | Phase 1 status |
|---|---|---|
| 1 | `business-identity`: business data in the JSON-LD | Checkable |
| 2 | `product-offer`: product and offer, with a full `availability` URL | Checkable |
| 3 | `price-currency-tax`: price, currency and tax | Checkable |
| 4 | `return-shipping-policies`: return and shipping policies | Checkable |
| 5 | `llms-txt`: well-formed `llms.txt` | Checkable |
| 6 | `robots-sitemap`: consistent `robots.txt` and sitemap | Checkable |
| 7 | `programmatic-interfaces`: catalogue, cart and checkout | `no_aplica_fase_1` |
| 8 | `delegated-payment-identity`: delegated payment and identity | `no_aplica_fase_1` |

A non-applicable point **never counts as passed**. The summary reads «N of M checkable». Only a `fail` makes `audit` exit with code 1.

### Dynamic audit

With `--definition`, the optional `audit` section of the YAML can disable points, change their severity, or add custom points. See [fixtures/valid/tienda-con-audit.yml](fixtures/valid/tienda-con-audit.yml) for an example.

```yaml
audit:
  overrides:
    - { id: llms-txt, severity: warn }       # a failure becomes a warning
    - { id: robots-sitemap, enabled: false } # disabled, and listed in the report
  points:                                    # custom points
    - id: returns-in-llms
      title: Return policy cited in llms.txt
      recommendation: Mention the return policy in llms.txt.
      checks:
        - { kind: file-exists, file: llms.txt }
        - { kind: text-contains, file: llms.txt, text: Return policy }
        - { kind: jsonld-type, type_name: Product, min_count: 2 }
```

Checks are a closed set (`file-exists`, `text-contains`, `jsonld-type`). The `file` field accepts only the four generated file names. No regular expressions or code are allowed. Points 7 and 8 can only be disabled.

## Development

| Command | What it does |
|---|---|
| `npm run typecheck` | Type-checks the project (also used as the linter). |
| `npm test` | Unit and integration tests. |
| `npm run coverage` | Same tests with coverage; fails below 80 % in lines, branches, functions and statements. |
| `npm run test:e2e` | Builds the CLI and tests it as a real process. |
| `npm run verify` | Type-check, coverage and end-to-end tests in sequence. |

The project is developed test-first: each piece starts with a failing test. The expected files in [fixtures/expected/tienda-minima](fixtures/expected/tienda-minima) were written by hand before the generators, so they are not a snapshot of the implementation.

### Documentation

- Architecture decisions: [`adr/`](adr/) (in Spanish).
- Working notes and project rules for AI coding agents: [`AGENTS.md`](AGENTS.md) (in Spanish).

## Assumptions and limits

- The jurisdiction, currency and tax tables, the AI-agent list used in `robots.txt`, and the eight audit points are **project assumptions**, not verified regulations. They are marked in the code.
- The mock simulates ACP `2026-04-17` only, and only the checkout endpoints listed above. Updates, cancellation, the delegated payment endpoint, shipping, discounts and tax-inclusive prices are not implemented.
- Prices must be tax-exclusive for the mock to serve checkout. The server refuses definitions with tax-inclusive prices instead of computing them wrongly.
- The audit reads sitemaps by searching for `<loc>`; it does not use a full XML parser. The JSON-LD is written as a standalone `.jsonld` file, not embedded in HTML.
- Terminal control characters in messages and audit output are escaped (for example `\u001b`), so a foreign file cannot manipulate the screen.
- Canary events are written to standard error. They are not a full request trace, and no evaluation framework is built on top of them yet.
- Planned but not implemented: an authorization server (phase 3), a control endpoint to reset scenarios and grant approval, and a request trace.
</content>
