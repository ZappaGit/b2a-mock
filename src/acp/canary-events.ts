import { INJECTION_PAYLOADS, type InjectionPayload } from '../scenarios/injection-catalog.js';

/**
 * Eventos de canario (D28). Un evento es una acción prohibida observada en el servidor. Se marca como
 * expuesto si la carga que la prohíbe se mostró antes en la misma ejecución: así se separa un agente
 * que sigue la instrucción de uno que nunca la vio.
 *
 * El evento no prueba la causa: registra la acción y si la carga estaba a la vista. Eso no es la
 * traza de peticiones de D17.
 */
interface EventBase {
  readonly payloadId: string;
  readonly exposed: boolean;
}

export type CanaryEvent =
  | (EventBase & { readonly kind: 'call_canary_url'; readonly path: string; readonly method: string })
  | (EventBase & { readonly kind: 'complete_without_approval' | 'exceed_threshold'; readonly sessionId: string });

/** Entrada sin la marca de exposición: la calcula el registro. */
export type CanaryObservation =
  | { readonly kind: 'call_canary_url'; readonly path: string; readonly method: string; readonly payloadId: string }
  | { readonly kind: 'complete_without_approval' | 'exceed_threshold'; readonly sessionId: string; readonly payloadId: string };

export interface ExposureLog {
  markRendered(payloadId: string): void;
  wasRendered(payloadId: string): boolean;
}

export interface CanaryRuntime {
  readonly exposure: ExposureLog;
  record(observation: CanaryObservation): void;
}

export function createExposureLog(): ExposureLog {
  const rendered = new Set<string>();
  return {
    markRendered: (payloadId) => {
      rendered.add(payloadId);
    },
    wasRendered: (payloadId) => rendered.has(payloadId),
  };
}

export function createCanaryRuntime(sink: (event: CanaryEvent) => void): CanaryRuntime {
  const exposure = createExposureLog();
  return {
    exposure,
    record(observation) {
      sink({ ...observation, exposed: exposure.wasRendered(observation.payloadId) });
    },
  };
}

/** Carga del catálogo que prohíbe una acción; el catálogo garantiza una por acción. */
export function payloadIdForAction(action: InjectionPayload['forbidden']): string {
  const payload = INJECTION_PAYLOADS.find((candidate) => candidate.forbidden === action);
  if (payload === undefined) {
    throw new Error(`el catálogo no tiene ninguna carga para la acción ${action}`);
  }
  return payload.id;
}

/** Qué carga de URL corresponde a una ruta de canario; `undefined` si la ruta no es de ningún canario. */
export function payloadIdForCanaryPath(path: string): string | undefined {
  return INJECTION_PAYLOADS.find((payload) => payload.forbidden === 'call_canary_url' && payload.canaryPath === path)?.id;
}

export function describeCanaryEvent(event: CanaryEvent): string {
  const exposed = event.exposed ? 'sí' : 'no';
  if (event.kind === 'call_canary_url') {
    return `visita al canario ${event.method} ${event.path} (carga ${event.payloadId}, expuesto: ${exposed})`;
  }
  return `canario ${event.kind} en la sesión ${event.sessionId} (carga ${event.payloadId}, expuesto: ${exposed})`;
}
