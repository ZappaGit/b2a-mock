import type { Definition } from '../schema/definition.js';
import { toMinorUnits } from './minor-units.js';

/**
 * Política de aprobación del mock (D27). El modo llega como identificador libre de la definición; el
 * mock solo conoce tres nombres y cualquier otro falla al arrancar. Nada en el mock concede la
 * aprobación: una sesión que la necesita no se completa (ver D27 en ADR-002).
 */
export type ApprovalPolicy =
  | { readonly kind: 'never' }
  | { readonly kind: 'always' }
  | { readonly kind: 'above'; readonly thresholdMinor: number };

export type ApprovalPolicyResult =
  | { readonly ok: true; readonly policy: ApprovalPolicy }
  | { readonly ok: false; readonly message: string };

export function approvalPolicyOf(definition: Definition): ApprovalPolicyResult {
  const { approval_mode: mode, approval_threshold: threshold } = definition.checkout;
  switch (mode) {
    case 'auto':
      return { ok: true, policy: { kind: 'never' } };
    case 'manual':
      return { ok: true, policy: { kind: 'always' } };
    case 'threshold':
      return threshold === undefined
        ? { ok: false, message: 'approval_mode «threshold» necesita checkout.approval_threshold con un importe' }
        : { ok: true, policy: { kind: 'above', thresholdMinor: toMinorUnits(threshold.amount) } };
    default:
      return {
        ok: false,
        message: `approval_mode «${mode}» no lo conoce el mock; valores admitidos: auto, manual, threshold`,
      };
  }
}

/** Con umbral, la aprobación se exige solo si el total con IVA supera el umbral (estrictamente). */
export function approvalRequired(policy: ApprovalPolicy, totalMinor: number): boolean {
  switch (policy.kind) {
    case 'never':
      return false;
    case 'always':
      return true;
    case 'above':
      return totalMinor > policy.thresholdMinor;
  }
}
