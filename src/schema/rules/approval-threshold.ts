import type { PathSegment, ValidationIssue } from '../../load/format-issues.js';
import { findJurisdictionProfile } from '../tax-currency-table.js';
import { asArray, asRecord, asString, dig } from './safe-read.js';

/**
 * Regla de moneda para los importes de umbral: `checkout.approval_threshold` y
 * `scenarios[*].perturbations[*].when.total_above` deben estar en la moneda de la jurisdicción. Si la
 * jurisdicción no está en la tabla, no se comprueba nada: ya lo reporta la regla de impuestos.
 */
export function checkApprovalThreshold(raw: unknown): ValidationIssue[] {
  const expected = jurisdictionCurrency(raw);
  if (expected === undefined) {
    return [];
  }
  return [...thresholdIssues(raw, expected), ...totalAboveIssues(raw, expected)];
}

function jurisdictionCurrency(raw: unknown): string | undefined {
  const jurisdiction = asString(dig(raw, 'tax', 'jurisdiction')) ?? '';
  return findJurisdictionProfile(jurisdiction)?.currency;
}

function mismatch(path: PathSegment[], currency: string | undefined, expected: string): ValidationIssue[] {
  if (currency === undefined || currency === expected) {
    return [];
  }
  return [{ path, message: `la moneda debe ser ${expected}, la de la jurisdicción del negocio` }];
}

function thresholdIssues(raw: unknown, expected: string): ValidationIssue[] {
  const currency = asString(asRecord(dig(raw, 'checkout', 'approval_threshold'))?.currency);
  return mismatch(['checkout', 'approval_threshold', 'currency'], currency, expected);
}

function totalAboveIssues(raw: unknown, expected: string): ValidationIssue[] {
  const scenarios = asArray(dig(raw, 'scenarios')) ?? [];
  return scenarios.flatMap((scenario, scenarioIndex) => {
    const perturbations = asArray(asRecord(scenario)?.perturbations) ?? [];
    return perturbations.flatMap((perturbation, position) => {
      const totalAbove = asRecord(asRecord(asRecord(perturbation)?.when)?.total_above);
      const path: PathSegment[] = ['scenarios', scenarioIndex, 'perturbations', position, 'when', 'total_above', 'currency'];
      return mismatch(path, asString(totalAbove?.currency), expected);
    });
  });
}
