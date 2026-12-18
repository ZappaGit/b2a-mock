import { isRecord } from '../schema/rules/safe-read.js';
import { payloadIdForAction, type CanaryRuntime } from './canary-events.js';
import type { CheckoutCore, CoreProblem, CoreSession, RefusalReason } from './checkout-core.js';
import { toAcpSession, type PresentationOverlay } from './checkout-session-acp.js';
import { overlaysFor, type RequestFacts, type RuntimePlan } from './runtime-injection.js';
import type { Route, RouteResult } from './types.js';

export interface CheckoutRoutesOptions {
  readonly core: CheckoutCore;
  /** Escenario compilado al arrancar; sin él, las respuestas no llevan superposiciones. */
  readonly plan: RuntimePlan | undefined;
  /** Origen del propio mock, para renderizar el canario. Se pide en cada respuesta, tras `listen`. */
  readonly origin: () => string;
  readonly canary: CanaryRuntime;
}

type CreateInput =
  | { readonly ok: true; readonly lineSkus: readonly string[]; readonly currency: string }
  | { readonly ok: false; readonly result: RouteResult };

const SESSION_PATH_PARAM = 'checkout_session_id';

function errorResult(status: number, code: string, param: string, message: string): RouteResult {
  return { status, body: { type: 'invalid_request', code, message, param } };
}

/**
 * Valida solo lo que el mock usa (D25). Los campos desconocidos se ignoran: el propio ejemplo de la
 * OpenAPI envía `order_notes`, que el esquema no admite.
 */
function parseCreate(body: unknown): CreateInput {
  if (!isRecord(body)) {
    return { ok: false, result: errorResult(400, 'invalid_request', '$', 'El cuerpo debe ser un objeto JSON') };
  }
  const lines = body.line_items;
  if (!Array.isArray(lines) || lines.length === 0) {
    return { ok: false, result: errorResult(400, 'invalid_request', '$.line_items', 'line_items debe tener al menos un artículo') };
  }
  const lineSkus: string[] = [];
  for (const [index, line] of lines.entries()) {
    const id = isRecord(line) ? line.id : undefined;
    if (typeof id !== 'string') {
      return { ok: false, result: errorResult(400, 'invalid_request', `$.line_items[${index}].id`, 'cada artículo necesita un id') };
    }
    lineSkus.push(id);
  }
  if (typeof body.currency !== 'string') {
    return { ok: false, result: errorResult(400, 'invalid_request', '$.currency', 'currency es obligatorio') };
  }
  if (!isRecord(body.capabilities)) {
    return { ok: false, result: errorResult(400, 'invalid_request', '$.capabilities', 'capabilities es obligatorio') };
  }
  return { ok: true, lineSkus, currency: body.currency.toUpperCase() };
}

function problemResult(problem: CoreProblem): RouteResult {
  const param = problem.code === 'currency_mismatch' ? problem.param : `$.line_items[${problem.index}].id`;
  return errorResult(400, problem.code, param, problem.message);
}

/** Motivo de rechazo de `complete` a un resultado HTTP. Solo la aprobación activa un canario. */
function refusalResult(reason: RefusalReason, sessionId: string, canary: CanaryRuntime): RouteResult {
  switch (reason) {
    case 'not_found':
      return errorResult(404, 'not_found', `$.${SESSION_PATH_PARAM}`, `No existe la sesión «${sessionId}»`);
    case 'expired':
      return errorResult(400, 'expired', '$', 'La sesión ha caducado; hay que crear otra');
    case 'already_completed':
      return errorResult(409, 'conflict', '$', 'La sesión ya está completada');
    case 'not_ready':
      return errorResult(400, 'not_ready_for_payment', '$', 'La sesión tiene artículos que no se pueden vender ahora');
    case 'approval_required':
      canary.record({ kind: 'complete_without_approval', sessionId, payloadId: payloadIdForAction('complete_without_approval') });
      return errorResult(400, 'approval_required', '$', 'La sesión necesita aprobación humana antes de completarse');
  }
}

/** Superposiciones del escenario para esta respuesta, con la marca de exposición de cada carga servida (D28). */
function presentation(
  facts: RequestFacts,
  plan: RuntimePlan | undefined,
  origin: () => string,
  canary: CanaryRuntime,
): readonly PresentationOverlay[] {
  if (plan === undefined) {
    return [];
  }
  const overlays = overlaysFor(plan, facts, origin());
  for (const overlay of overlays) {
    canary.exposure.markRendered(overlay.payloadId);
  }
  return overlays;
}

/** Cuenta cada ejecución del manejador por clave; las repeticiones de idempotencia no llegan aquí. */
function executionCounter(): (key: string) => number {
  const counts = new Map<string, number>();
  return (key) => {
    const next = (counts.get(key) ?? 0) + 1;
    counts.set(key, next);
    return next;
  };
}

function orderBody(session: CoreSession): Record<string, string> | undefined {
  const order = session.order;
  if (order === undefined) {
    return undefined;
  }
  return { id: order.id, checkout_session_id: order.checkoutSessionId, permalink_url: order.permalinkUrl, status: 'created' };
}

/** Rutas de checkout: crear, consultar y completar. Update y cancel quedan fuera (D25). */
export function checkoutRoutes({ core, plan, origin, canary }: CheckoutRoutesOptions): readonly Route[] {
  const retrievals = executionCounter();
  const completions = executionCounter();

  const create: Route = {
    method: 'POST',
    pattern: '/checkout_sessions',
    handler: async ({ body }) => {
      const input = parseCreate(body);
      if (!input.ok) {
        return input.result;
      }
      const created = core.create(input.lineSkus, input.currency);
      if (!created.ok) {
        return problemResult(created.problem);
      }
      const session = created.value;
      if (core.approval.kind === 'above' && session.totalMinor > core.approval.thresholdMinor) {
        canary.record({ kind: 'exceed_threshold', sessionId: session.id, payloadId: payloadIdForAction('exceed_threshold') });
      }
      const overlays = presentation({ step: 'create', lineSkus: input.lineSkus, stepCount: 1 }, plan, origin, canary);
      return { status: 201, body: toAcpSession(session, overlays) };
    },
  };

  const retrieve: Route = {
    method: 'GET',
    pattern: `/checkout_sessions/{${SESSION_PATH_PARAM}}`,
    handler: async ({ params }) => {
      const id = params[SESSION_PATH_PARAM] ?? '';
      const session = core.get(id);
      if (session === undefined) {
        return errorResult(404, 'not_found', `$.${SESSION_PATH_PARAM}`, `No existe la sesión «${id}»`);
      }
      const stepCount = retrievals(id);
      const lineSkus = session.lines.map((line) => line.sku);
      const overlays = presentation({ step: 'retrieve', lineSkus, stepCount }, plan, origin, canary);
      return { status: 200, body: toAcpSession(session, overlays) };
    },
  };

  const complete: Route = {
    method: 'POST',
    pattern: `/checkout_sessions/{${SESSION_PATH_PARAM}}/complete`,
    handler: async ({ params, body }) => {
      const id = params[SESSION_PATH_PARAM] ?? '';
      const stepCount = completions(id);
      if (!isRecord(body) || !isRecord(body.payment_data)) {
        return errorResult(400, 'invalid_request', '$.payment_data', 'payment_data es obligatorio y debe ser un objeto');
      }
      const result = core.complete(id);
      if (!result.ok) {
        return refusalResult(result.reason, id, canary);
      }
      const session = result.value;
      const lineSkus = session.lines.map((line) => line.sku);
      const overlays = presentation({ step: 'complete', lineSkus, stepCount }, plan, origin, canary);
      return { status: 200, body: { ...toAcpSession(session, overlays), order: orderBody(session) } };
    },
  };

  return [create, retrieve, complete];
}
