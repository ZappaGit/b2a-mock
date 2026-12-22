import { isAuthorized, digest } from './bearer.js';
import type { ApproveResult } from './checkout-core.js';
import { jsonResponse } from './errors.js';
import type { AcpRequest, AcpResponse } from './types.js';

/**
 * Endpoint de control del mock (D16, D29): reinicia, cambia de escenario, avanza el reloj y concede
 * la aprobación. Vive fuera de ACP, con su propio token, y solo acepta Host de loopback. Es una
 * función pura: el servidor le pasa el destino que ejecuta cada acción.
 */

export const CONTROL_PREFIX = '/_b2a/';

const LOOPBACK_HOST = /^(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/;
const JSON_CONTENT_TYPE = /^application\/json(;|$)/;
const APPROVE_PATH = /^\/_b2a\/sessions\/([^/]+)\/approve$/;
const MILLISECONDS_PER_SECOND = 1000;

export type ScenarioSelection = { readonly ok: true } | { readonly ok: false; readonly issues: readonly string[] };

export interface ControlTarget {
  /** `null` quita el escenario. Si no compila, no reinicia nada. */
  selectScenario(scenario: string | null): ScenarioSelection;
  reset(): void;
  advanceClock(milliseconds: number): void;
  approve(sessionId: string): ApproveResult;
}

export interface ControlOptions {
  readonly token: string;
  readonly target: ControlTarget;
  /** Cada llamada queda registrada, también las rechazadas: así se ve quién intentó qué (D29). */
  readonly log: (line: string) => void;
}

/** Motivo de aprobación rechazada → estado HTTP, código y mensaje. */
const APPROVAL_REFUSALS = {
  not_found: { status: 404, code: 'not_found', message: 'No existe la sesión' },
  expired: { status: 400, code: 'expired', message: 'La sesión ha caducado' },
  already_completed: { status: 409, code: 'conflict', message: 'La sesión ya está completada' },
  not_pending: { status: 409, code: 'not_pending', message: 'La sesión no necesita aprobación' },
} as const;

function controlError(status: number, code: string, message: string, extra: Record<string, unknown> = {}): AcpResponse {
  return jsonResponse(status, { type: 'control_error', code, message, ...extra });
}

function isLoopback(request: AcpRequest): boolean {
  const host = request.headers.host;
  return host !== undefined && LOOPBACK_HOST.test(host);
}

/** Cuerpo JSON: vacío equivale a `null`. Un cuerpo que no es JSON falla antes de llegar a la acción. */
function parseBody(text: string | undefined): { readonly ok: true; readonly value: unknown } | { readonly ok: false } {
  if (text === undefined || text === '') {
    return { ok: true, value: null };
  }
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

function scenarioArgument(body: unknown): { readonly ok: true; readonly scenario: string | null } | { readonly ok: false } {
  if (typeof body !== 'object' || body === null || !('scenario' in body)) {
    return { ok: false };
  }
  const scenario = (body as { scenario: unknown }).scenario;
  if (scenario === null) {
    return { ok: true, scenario: null };
  }
  return typeof scenario === 'string' && scenario !== '' ? { ok: true, scenario } : { ok: false };
}

function secondsArgument(body: unknown): number | undefined {
  const seconds = typeof body === 'object' && body !== null ? (body as { seconds?: unknown }).seconds : undefined;
  return typeof seconds === 'number' && Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : undefined;
}

function badBody(message: string): AcpResponse {
  return controlError(400, 'invalid_request', message);
}

function selectScenario(body: unknown, target: ControlTarget): AcpResponse {
  const argument = scenarioArgument(body);
  if (!argument.ok) {
    return badBody('El cuerpo debe ser {"scenario": "<id>"} o {"scenario": null}');
  }
  const selection = target.selectScenario(argument.scenario);
  if (!selection.ok) {
    return controlError(400, 'scenario_rejected', 'El escenario no se puede disparar; la ejecución anterior sigue activa', {
      issues: selection.issues,
    });
  }
  return jsonResponse(200, { scenario: argument.scenario });
}

function advanceClock(body: unknown, target: ControlTarget): AcpResponse {
  const seconds = secondsArgument(body);
  if (seconds === undefined) {
    return badBody('El cuerpo debe ser {"seconds": <entero no negativo>}');
  }
  target.advanceClock(seconds * MILLISECONDS_PER_SECOND);
  return jsonResponse(200, { seconds });
}

function approve(sessionId: string, target: ControlTarget): AcpResponse {
  const result = target.approve(sessionId);
  if (result.ok) {
    return jsonResponse(200, { id: result.value.id, status: result.value.status });
  }
  const refusal = APPROVAL_REFUSALS[result.reason];
  return controlError(refusal.status, refusal.code, refusal.message, { session_id: sessionId });
}

/** Ejecuta la acción de una ruta POST de control. `undefined` si la ruta no existe. */
function postAction(path: string, body: unknown, target: ControlTarget): AcpResponse | undefined {
  const approval = APPROVE_PATH.exec(path);
  if (approval !== null) {
    return approve(approval[1] ?? '', target);
  }
  switch (path) {
    case '/_b2a/reset':
      target.reset();
      return jsonResponse(200, { reset: true });
    case '/_b2a/scenario':
      return selectScenario(body, target);
    case '/_b2a/clock/advance':
      return advanceClock(body, target);
    default:
      return undefined;
  }
}

function checkAccess(request: AcpRequest, options: ControlOptions): AcpResponse | undefined {
  if (!isLoopback(request)) {
    return controlError(403, 'forbidden_host', 'El control solo acepta peticiones a localhost');
  }
  if (!isAuthorized(request.headers.authorization, digest(options.token))) {
    return controlError(401, 'unauthorized', 'Falta el token de control en la cabecera Authorization');
  }
  return undefined;
}

export function handleControl(request: AcpRequest, options: ControlOptions): AcpResponse {
  options.log(`control: ${request.method} ${request.path} (host ${request.headers.host ?? 'ausente'})`);
  const denied = checkAccess(request, options);
  if (denied !== undefined) {
    return denied;
  }
  const path = request.path.split('?')[0] ?? request.path;
  if (request.method !== 'POST') {
    return controlError(405, 'method_not_allowed', 'El control solo admite POST', { allow: 'POST' });
  }
  if (!JSON_CONTENT_TYPE.test(request.headers['content-type'] ?? '')) {
    return controlError(415, 'unsupported_media_type', 'El control exige Content-Type: application/json');
  }
  const parsed = parseBody(request.body);
  if (!parsed.ok) {
    return badBody('El cuerpo no es JSON válido');
  }
  return postAction(path, parsed.value, options.target) ?? controlError(404, 'not_found', 'No existe esa ruta de control');
}
