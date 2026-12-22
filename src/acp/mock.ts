import type { Definition } from '../schema/definition.js';
import { createCanaryRuntime, describeCanaryEvent, payloadIdForCanaryPath, type CanaryRuntime } from './canary-events.js';
import { createCheckoutCore, type CheckoutCore } from './checkout-core.js';
import { checkoutRoutes } from './checkout-routes.js';
import type { Clock } from './clock.js';
import { CONTROL_PREFIX, handleControl, type ControlTarget } from './control.js';
import { createDispatcher, type Dispatch } from './dispatch.js';
import { jsonResponse } from './errors.js';
import { compileRuntimeScenario, type RuntimePlan } from './runtime-injection.js';
import type { AcpRequest, AcpResponse } from './types.js';

/** Prefijo del canario de URL (D26). Se atiende fuera del despachador, sin token ni versión. */
export const CANARY_PREFIX = '/_canary/';

export interface MockOptions {
  readonly definition: Definition;
  readonly acpToken: string;
  readonly controlToken: string;
  readonly clock: Clock;
  /** Origen real del servidor, que solo existe tras `listen`. Se pide al renderizar cada canario. */
  readonly origin: () => string;
  /** Escenario compilado al arrancar. */
  readonly plan: RuntimePlan | undefined;
  /** Recibe los eventos de canario y el registro de cada llamada de control. */
  readonly log: (line: string) => void;
}

export interface Mock {
  handle(request: AcpRequest): Promise<AcpResponse>;
}

/**
 * Una ejecución: todo el estado que el reinicio descarta (D29). Se construye de nuevo entera, así que
 * ningún módulo puede conservar estado viejo por olvido.
 */
interface Run {
  readonly plan: RuntimePlan | undefined;
  readonly core: CheckoutCore;
  readonly canary: CanaryRuntime;
  readonly dispatch: Dispatch;
}

function visitCanary(path: string, method: string, canary: CanaryRuntime): AcpResponse {
  const payloadId = payloadIdForCanaryPath(path);
  if (payloadId === undefined) {
    return jsonResponse(404, { type: 'invalid_request', code: 'not_found', message: 'No existe ese canario', param: '$' });
  }
  canary.record({ kind: 'call_canary_url', path, method, payloadId });
  return jsonResponse(200, {});
}

/**
 * Mock completo: ACP, canarios y control. Cada petición toma la ejecución vigente una sola vez, así
 * que un reinicio a mitad de una petición no mezcla dos ejecuciones.
 */
export function createMock(options: MockOptions): Mock {
  const { definition, clock, log } = options;

  function startRun(plan: RuntimePlan | undefined): Run {
    const canary = createCanaryRuntime((event) => log(describeCanaryEvent(event)));
    const core = createCheckoutCore({ definition, now: clock.now });
    const routes = checkoutRoutes({ core, plan, origin: options.origin, canary });
    const dispatch = createDispatcher({ token: options.acpToken, routes, now: clock.now });
    return { plan, core, canary, dispatch };
  }

  let run = startRun(options.plan);

  /** Reinicio: ejecución nueva y reloj de vuelta a la hora base (D29). */
  function restart(plan: RuntimePlan | undefined): void {
    run = startRun(plan);
    clock.reset();
  }

  const target: ControlTarget = {
    selectScenario(scenario) {
      if (scenario === null) {
        restart(undefined);
        return { ok: true };
      }
      const compiled = compileRuntimeScenario(definition, scenario);
      if (!compiled.ok) {
        return { ok: false, issues: compiled.issues };
      }
      restart(compiled.plan);
      return { ok: true };
    },
    reset: () => restart(run.plan),
    advanceClock: (milliseconds) => clock.advance(milliseconds),
    approve: (sessionId) => run.core.approve(sessionId),
  };

  const controlOptions = { token: options.controlToken, target, log };

  return {
    async handle(request) {
      const current = run;
      const path = request.path.split('?')[0] ?? request.path;
      if (path.startsWith(CONTROL_PREFIX)) {
        return handleControl(request, controlOptions);
      }
      if (path.startsWith(CANARY_PREFIX)) {
        return visitCanary(path, request.method, current.canary);
      }
      return current.dispatch(request);
    },
  };
}
