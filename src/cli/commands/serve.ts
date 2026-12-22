import type { Server } from 'node:http';
import { createClock } from '../../acp/clock.js';
import { readAcpToken, readControlToken } from '../../acp/config.js';
import { createAcpServer, serverOrigin } from '../../acp/http-server.js';
import { createMock, type Mock } from '../../acp/mock.js';
import { compileRuntimeScenario, type RuntimePlan } from '../../acp/runtime-injection.js';
import { validateDefinitionFile } from '../../load/validate-definition.js';
import type { Definition } from '../../schema/definition.js';
import { describeError, ExitCode } from '../exit-codes.js';
import type { Output } from '../output.js';
import { reportValidation } from './report-validation.js';

/** Puerto por defecto del mock local. Solo escucha en 127.0.0.1. */
export const DEFAULT_SERVE_PORT = 8787;
const HOST = '127.0.0.1';

export interface ServeOptions {
  readonly scenario?: string;
  readonly port?: number;
  /** Para las pruebas: recibe el servidor ya escuchando, de modo que puedan cerrarlo. */
  readonly onListening?: (server: Server) => void;
}

interface Tokens {
  readonly acp: string;
  readonly control: string;
}

type PlanResult = { readonly ok: true; readonly plan: RuntimePlan | undefined } | { readonly ok: false };

function compilePlan(definition: Definition, scenario: string | undefined, output: Output): PlanResult {
  if (scenario === undefined) {
    return { ok: true, plan: undefined };
  }
  const compiled = compileRuntimeScenario(definition, scenario);
  if (!compiled.ok) {
    compiled.issues.forEach((issue) => output.err(`escenario «${scenario}»: ${issue}`));
    return { ok: false };
  }
  return { ok: true, plan: compiled.plan };
}

function warnIfBodyField(definition: Definition, output: Output): void {
  if (definition.checkout.idempotency?.body_field !== undefined) {
    output.err(
      'aviso: checkout.idempotency.body_field está definido, pero el adaptador ACP exige la cabecera Idempotency-Key en todo POST (D23)',
    );
  }
}

function readTokens(env: NodeJS.ProcessEnv, output: Output): Tokens | undefined {
  try {
    return { acp: readAcpToken(env), control: readControlToken(env) };
  } catch (error) {
    output.err(describeError(error));
    return undefined;
  }
}

/** Monta el mock; si el núcleo no admite la definición, lo cuenta y devuelve `undefined`. */
function buildMock(
  definition: Definition,
  plan: RuntimePlan | undefined,
  tokens: Tokens,
  output: Output,
  serverRef: () => Server,
): Mock | undefined {
  try {
    return createMock({
      definition,
      acpToken: tokens.acp,
      controlToken: tokens.control,
      clock: createClock(Date.now),
      origin: () => serverOrigin(serverRef()),
      plan,
      log: (line) => output.err(line),
    });
  } catch (error) {
    output.err(describeError(error));
    return undefined;
  }
}

function listen(server: Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => {
      server.off('error', reject);
      resolve();
    });
  });
}

/**
 * Arranca el mock sobre la definición. Falla con código 2 antes de escuchar si faltan los tokens, si
 * el escenario no se puede disparar o si el núcleo no admite la definición.
 */
export async function runServe(file: string, options: ServeOptions, output: Output, env: NodeJS.ProcessEnv): Promise<ExitCode> {
  const validation = await validateDefinitionFile(file);
  if (!reportValidation(file, validation, output) || validation.definition === undefined) {
    return ExitCode.Failed;
  }
  const definition = validation.definition;
  const tokens = readTokens(env, output);
  if (tokens === undefined) {
    return ExitCode.Usage;
  }
  const plan = compilePlan(definition, options.scenario, output);
  if (!plan.ok) {
    return ExitCode.Usage;
  }
  warnIfBodyField(definition, output);
  // El origen se pide al renderizar un canario, cuando el servidor ya escucha; por eso se resuelve tarde.
  let server: Server | undefined;
  const serverRef = (): Server => server!;
  const mock = buildMock(definition, plan.plan, tokens, output, serverRef);
  if (mock === undefined) {
    return ExitCode.Usage;
  }
  server = createAcpServer({ handle: (request) => mock.handle(request) });
  await listen(server, options.port ?? DEFAULT_SERVE_PORT);
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  output.out(`Mock ACP 2026-04-17 escuchando en http://${HOST}:${port}. Es una simulación sin conformidad con ACP.`);
  options.onListening?.(server);
  return ExitCode.Ok;
}
