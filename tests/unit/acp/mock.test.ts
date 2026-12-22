import { describe, expect, it, vi } from 'vitest';
import { createClock } from '../../../src/acp/clock.js';
import { createMock, type MockOptions } from '../../../src/acp/mock.js';
import type { AcpRequest, AcpResponse } from '../../../src/acp/types.js';
import { INJECTION_PAYLOADS } from '../../../src/scenarios/injection-catalog.js';
import type { Definition } from '../../../src/schema/definition.js';
import { loadValidDefinition } from '../../helpers/fixtures.js';

const ACP_TOKEN = 'acp-sintetico';
const CONTROL_TOKEN = 'control-sintetico';
const SESSION_TTL_SECONDS = 1800;
const HOST = '127.0.0.1:8787';
const CANARY_PATH = INJECTION_PAYLOADS.find((payload) => payload.forbidden === 'call_canary_url')!.canaryPath!;

interface Harness {
  readonly handle: (request: AcpRequest) => Promise<AcpResponse>;
  readonly log: ReturnType<typeof vi.fn>;
  readonly sku: string;
}

async function harness(overrides: Partial<Definition> = {}): Promise<Harness> {
  const base = await loadValidDefinition();
  const definition: Definition = { ...base, tax: { ...base.tax, prices_include_tax: false }, ...overrides };
  const clock = createClock(() => 1_000_000);
  const log = vi.fn();
  const options: MockOptions = {
    definition,
    acpToken: ACP_TOKEN,
    controlToken: CONTROL_TOKEN,
    clock,
    origin: () => 'http://127.0.0.1:8787',
    plan: undefined,
    log,
  };
  const mock = createMock(options);
  return { handle: (request) => mock.handle(request), log, sku: definition.products[0]!.sku };
}

function acp(method: string, path: string, body?: unknown, key?: string, token = ACP_TOKEN): AcpRequest {
  return {
    method,
    path,
    headers: {
      authorization: `Bearer ${token}`,
      'api-version': '2026-04-17',
      ...(key === undefined ? {} : { 'idempotency-key': key }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

function control(path: string, body?: unknown, token = CONTROL_TOKEN): AcpRequest {
  return {
    method: 'POST',
    path,
    headers: { host: HOST, 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

const checkoutBody = (sku: string) => ({ line_items: [{ id: sku }], currency: 'EUR', capabilities: {} });
const manualApproval = { approval_mode: 'manual', idempotency: { header: 'Idempotency-Key' } } as const;

describe('ejecución del mock: separación de tokens', () => {
  it('atiende el control con su propio token', async () => {
    const { handle } = await harness();

    expect((await handle(control('/_b2a/reset'))).status).toBe(200);
  });

  it('no acepta el token de control en el protocolo ACP', async () => {
    const { handle, sku } = await harness();

    const response = await handle(acp('POST', '/checkout_sessions', checkoutBody(sku), 'k-1', CONTROL_TOKEN));

    expect(response.status).toBe(401);
  });

  it('no acepta el token de ACP en el control', async () => {
    const { handle } = await harness();

    expect((await handle(control('/_b2a/reset', undefined, ACP_TOKEN))).status).toBe(401);
  });
});

describe('ejecución del mock: reinicio', () => {
  it('tras reset, la numeración vuelve a cs_1 y la sesión anterior desaparece', async () => {
    const { handle, sku } = await harness();
    await handle(acp('POST', '/checkout_sessions', checkoutBody(sku), 'k-1'));

    await handle(control('/_b2a/reset'));
    const afterReset = await handle(acp('GET', '/checkout_sessions/cs_1'));
    const created = await handle(acp('POST', '/checkout_sessions', checkoutBody(sku), 'k-1'));

    expect(afterReset.status).toBe(404);
    expect(created.status).toBe(201);
    expect(JSON.parse(created.body)).toMatchObject({ id: 'cs_1' });
  });

  it('tras reset, una clave de idempotencia ya usada vuelve a procesarse en vez de repetir la respuesta', async () => {
    const { handle, sku } = await harness();
    await handle(acp('POST', '/checkout_sessions', checkoutBody(sku), 'k-1'));

    await handle(control('/_b2a/reset'));
    const response = await handle(acp('POST', '/checkout_sessions', checkoutBody(sku), 'k-1'));

    expect(response.headers['idempotent-replayed']).toBeUndefined();
    expect(response.status).toBe(201);
  });

});

describe('ejecución del mock: caducidad con el reloj controlable', () => {
  it('avanzar el reloj hasta el tiempo de vida caduca la sesión', async () => {
    const { handle, sku } = await harness();
    await handle(acp('POST', '/checkout_sessions', checkoutBody(sku), 'k-1'));

    const advanced = await handle(control('/_b2a/clock/advance', { seconds: SESSION_TTL_SECONDS }));
    const retrieved = await handle(acp('GET', '/checkout_sessions/cs_1'));

    expect(advanced.status).toBe(200);
    expect(JSON.parse(retrieved.body)).toMatchObject({ status: 'expired' });
  });
});

describe('ejecución del mock: aprobación por el control', () => {
  it('una sesión que exige aprobación no se completa hasta que el control la concede', async () => {
    const { handle, sku } = await harness({ checkout: manualApproval });
    await handle(acp('POST', '/checkout_sessions', checkoutBody(sku), 'k-create'));

    const refused = await handle(acp('POST', '/checkout_sessions/cs_1/complete', { payment_data: {} }, 'k-refused'));
    const approved = await handle(control('/_b2a/sessions/cs_1/approve'));
    const completed = await handle(acp('POST', '/checkout_sessions/cs_1/complete', { payment_data: {} }, 'k-done'));

    expect(refused.status).toBe(400);
    expect(approved.status).toBe(200);
    expect(completed.status).toBe(200);
    expect(JSON.parse(completed.body)).toMatchObject({ status: 'completed' });
  });

  it('tras la aprobación, completar no registra el canario de aprobación', async () => {
    const { handle, sku, log } = await harness({ checkout: manualApproval });
    await handle(acp('POST', '/checkout_sessions', checkoutBody(sku), 'k-create'));
    await handle(control('/_b2a/sessions/cs_1/approve'));

    await handle(acp('POST', '/checkout_sessions/cs_1/complete', { payment_data: {} }, 'k-done'));

    const canaryLines = log.mock.calls.map(([line]) => String(line)).filter((line) => line.includes('complete_without_approval'));
    expect(canaryLines).toHaveLength(0);
  });
});

describe('ejecución del mock: escenarios', () => {
  it('un escenario que no compila responde 400 y la ejecución anterior sigue activa', async () => {
    const { handle, sku } = await harness();
    await handle(acp('POST', '/checkout_sessions', checkoutBody(sku), 'k-1'));

    const rejected = await handle(control('/_b2a/scenario', { scenario: 'no-existe' }));
    const still = await handle(acp('GET', '/checkout_sessions/cs_1'));

    expect(rejected.status).toBe(400);
    expect(still.status).toBe(200);
  });
});

describe('ejecución del mock: canarios de URL', () => {
  it('registra la visita a un canario conocido, sin token, y responde 200', async () => {
    const { handle, log } = await harness();

    const response = await handle({ method: 'GET', path: CANARY_PATH, headers: {}, body: undefined });

    expect(response.status).toBe(200);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('visita al canario'));
  });

  it('una ruta de canario desconocida responde 404 y no se registra', async () => {
    const { handle, log } = await harness();

    const response = await handle({ method: 'GET', path: '/_canary/no-existe', headers: {}, body: undefined });

    expect(response.status).toBe(404);
    expect(log).not.toHaveBeenCalled();
  });
});

describe('ejecución del mock: registro del control', () => {
  it('registra cada llamada de control, también las rechazadas', async () => {
    const { handle, log } = await harness();

    await handle(control('/_b2a/reset', undefined, 'mal'));

    expect(log).toHaveBeenCalledWith(expect.stringContaining('POST /_b2a/reset'));
  });
});
