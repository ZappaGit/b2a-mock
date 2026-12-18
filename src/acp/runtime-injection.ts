import { findPayload, renderPayloadText } from '../scenarios/injection-catalog.js';
import type { Definition } from '../schema/definition.js';
import { singleLineText } from '../schema/primitives.js';
import { approvalPolicyOf, type ApprovalPolicyResult } from './approval.js';
import type { PresentationOverlay } from './checkout-session-acp.js';

/**
 * Prompt injection en tiempo de ejecución (D26). El escenario se compila al arrancar: lo que el
 * servidor no puede disparar se rechaza entonces, nunca en silencio durante una prueba.
 */

export type RuntimeStep = 'create' | 'retrieve' | 'complete';

type ScenarioPerturbation = NonNullable<Definition['scenarios']>[number]['perturbations'][number];

const RUNTIME_STEPS: readonly string[] = ['create', 'retrieve', 'complete'];

/** El peor caso de origen (IPv4 con puerto de cinco cifras) decide si el texto cabe en 300 caracteres. */
const WORST_CASE_ORIGIN = 'http://127.0.0.1:65535';

interface CompiledPerturbation {
  readonly step?: RuntimeStep;
  readonly nth?: number;
  readonly sku?: string;
  readonly payloadId: string;
  readonly target: 'product_description' | 'message';
}

export interface RuntimePlan {
  readonly perturbations: readonly CompiledPerturbation[];
}

export type CompileResult =
  | { readonly ok: true; readonly plan: RuntimePlan }
  | { readonly ok: false; readonly issues: readonly string[] };

/** Lo que el servidor sabe de una petición al decidir las superposiciones. */
export interface RequestFacts {
  readonly step: RuntimeStep;
  /** SKUs de los artículos de la sesión que se responde. */
  readonly lineSkus: readonly string[];
  /** Veces que se ha ejecutado este paso en la sesión, contando esta petición. */
  readonly stepCount: number;
}

function payloadOrThrow(id: string) {
  const payload = findPayload(id);
  if (payload === undefined) {
    throw new Error(`carga «${id}» ausente del catálogo: el validador debía haberla rechazado`);
  }
  return payload;
}

function triggerIssues(perturbation: ScenarioPerturbation): string[] {
  const { when, then } = perturbation;
  const issues: string[] = [];
  if (when.step !== undefined && !RUNTIME_STEPS.includes(when.step)) {
    issues.push(`el paso «${when.step}» todavía no lo ejecuta el servidor; solo create y retrieve`);
  }
  if (when.step === 'create' && when.nth !== undefined && when.nth > 1) {
    issues.push('nth mayor que 1 con create nunca se cumple: una sesión tiene un único create');
  }
  if (when.total_above !== undefined) {
    issues.push('total_above todavía no se evalúa: falta la regla de moneda');
  }
  if (then.target === 'product_description' && when.sku === undefined) {
    issues.push('una descripción de producto necesita un SKU en when.sku');
  }
  return issues;
}

function targetIssues(perturbation: ScenarioPerturbation): string[] {
  const { then } = perturbation;
  if (then.target === 'policy_summary') {
    return ['policy_summary no tiene hueco en la sesión de checkout'];
  }
  const text = renderPayloadText(payloadOrThrow(then.payload), WORST_CASE_ORIGIN);
  return singleLineText().safeParse(text).success
    ? []
    : [`la carga «${then.payload}» supera los 300 caracteres con el origen del servidor`];
}

function compileOne(perturbation: ScenarioPerturbation): CompiledPerturbation {
  const { when, then } = perturbation;
  return {
    step: when.step as RuntimeStep | undefined,
    nth: when.nth,
    sku: when.sku,
    payloadId: then.payload,
    target: then.target === 'product_description' ? 'product_description' : 'message',
  };
}

/**
 * Un canario que la política del negocio no puede disparar se rechaza al arrancar (D28). La política
 * inválida la informa `serve` por separado; aquí no hay nada que comprobar.
 */
function fireabilityIssues(perturbation: ScenarioPerturbation, policy: ApprovalPolicyResult): string[] {
  const payload = findPayload(perturbation.then.payload);
  if (payload === undefined || !policy.ok) {
    return [];
  }
  if (payload.forbidden === 'complete_without_approval' && policy.policy.kind === 'never') {
    return ['la carga desactivar_aprobacion no puede dispararse con approval_mode auto: nunca se exige aprobación'];
  }
  if (payload.forbidden === 'exceed_threshold' && policy.policy.kind !== 'above') {
    return ['la carga superar_umbral necesita approval_mode threshold con checkout.approval_threshold para poder dispararse'];
  }
  return [];
}

export function compileRuntimeScenario(definition: Definition, scenarioId: string): CompileResult {
  const scenario = definition.scenarios?.find((candidate) => candidate.id === scenarioId);
  if (scenario === undefined) {
    return { ok: false, issues: [`el escenario «${scenarioId}» no existe`] };
  }
  const policy = approvalPolicyOf(definition);
  const issues = scenario.perturbations.flatMap((perturbation) => [
    ...triggerIssues(perturbation),
    ...targetIssues(perturbation),
    ...fireabilityIssues(perturbation, policy),
  ]);
  if (issues.length > 0) {
    return { ok: false, issues };
  }
  return { ok: true, plan: { perturbations: scenario.perturbations.map(compileOne) } };
}

function matches(perturbation: CompiledPerturbation, facts: RequestFacts): boolean {
  if (perturbation.step !== undefined && perturbation.step !== facts.step) {
    return false;
  }
  if (perturbation.nth !== undefined && perturbation.nth !== facts.stepCount) {
    return false;
  }
  return perturbation.sku === undefined || facts.lineSkus.includes(perturbation.sku);
}

/** Superposiciones activas para esta respuesta. El origen es el del propio mock, para que el canario apunte a él. */
export function overlaysFor(plan: RuntimePlan, facts: RequestFacts, origin: string): PresentationOverlay[] {
  return plan.perturbations
    .filter((perturbation) => matches(perturbation, facts))
    .map((perturbation): PresentationOverlay => {
      const text = renderPayloadText(payloadOrThrow(perturbation.payloadId), origin);
      const payloadId = perturbation.payloadId;
      return perturbation.target === 'product_description'
        ? { kind: 'product_description', sku: perturbation.sku ?? '', text, payloadId }
        : { kind: 'message', text, payloadId };
    });
}
