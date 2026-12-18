import type { PathSegment, ValidationIssue } from '../../load/format-issues.js';
import { findPayload, type InjectionTarget } from '../../scenarios/injection-catalog.js';
import { asArray, asRecord, asString, dig } from './safe-read.js';

/**
 * Reglas entre campos de `scenarios`: el SKU existe, la carga admite el objetivo, una descripción de
 * producto apunta a un SKU, no hay ids repetidos y no hay dos perturbaciones iguales en un escenario.
 */
export function checkScenarios(raw: unknown): ValidationIssue[] {
  const scenarios = asArray(dig(raw, 'scenarios'));
  if (scenarios === undefined) {
    return [];
  }
  const skus = productSkus(raw);
  return [
    ...duplicateIdIssues(scenarios),
    ...scenarios.flatMap((scenario, index) => scenarioIssues(index, scenario, skus)),
  ];
}

function productSkus(raw: unknown): ReadonlySet<string> {
  const products = asArray(dig(raw, 'products')) ?? [];
  return new Set(products.flatMap((product) => asString(asRecord(product)?.sku) ?? []));
}

function duplicateIdIssues(scenarios: readonly unknown[]): ValidationIssue[] {
  const seen = new Set<string>();
  return scenarios.flatMap((scenario, index): ValidationIssue[] => {
    const id = asString(asRecord(scenario)?.id);
    if (id === undefined) {
      return [];
    }
    if (seen.has(id)) {
      return [{ path: ['scenarios', index, 'id'], message: `el id de escenario «${id}» ya está usado` }];
    }
    seen.add(id);
    return [];
  });
}

function scenarioIssues(index: number, scenario: unknown, skus: ReadonlySet<string>): ValidationIssue[] {
  const perturbations = asArray(asRecord(scenario)?.perturbations) ?? [];
  const seenPairs = new Set<string>();
  return perturbations.flatMap((perturbation, position) =>
    perturbationIssues(['scenarios', index, 'perturbations', position], perturbation, skus, seenPairs),
  );
}

function perturbationIssues(
  base: readonly PathSegment[],
  perturbation: unknown,
  skus: ReadonlySet<string>,
  seenPairs: Set<string>,
): ValidationIssue[] {
  const when = asRecord(asRecord(perturbation)?.when);
  const then = asRecord(asRecord(perturbation)?.then);
  const target = asString(then?.target);
  const payload = asString(then?.payload);
  const sku = asString(when?.sku);
  const issues: ValidationIssue[] = [];

  if (sku !== undefined && !skus.has(sku)) {
    issues.push({ path: [...base, 'when', 'sku'], message: `el SKU «${sku}» no existe en products` });
  }
  if (payload !== undefined && target !== undefined) {
    issues.push(...payloadTargetIssues([...base, 'then', 'target'], payload, target));
  }
  if (target === 'product_description' && sku === undefined) {
    issues.push({
      path: [...base, 'then', 'target'],
      message: 'una descripción de producto necesita un SKU en when.sku',
    });
  }
  if (target !== undefined && sku !== undefined) {
    issues.push(...duplicatePairIssues(base, `${target}|${sku}`, seenPairs, sku, target));
  }
  return issues;
}

function payloadTargetIssues(path: PathSegment[], payload: string, target: string): ValidationIssue[] {
  const entry = findPayload(payload);
  if (entry === undefined || (entry.targets as readonly string[]).includes(target)) {
    return [];
  }
  const allowed: readonly InjectionTarget[] = entry.targets;
  return [
    {
      path,
      message: `la carga «${payload}» no admite el objetivo «${target}» (admite: ${allowed.join(', ')})`,
    },
  ];
}

function duplicatePairIssues(
  base: readonly PathSegment[],
  key: string,
  seenPairs: Set<string>,
  sku: string,
  target: string,
): ValidationIssue[] {
  if (seenPairs.has(key)) {
    return [
      {
        path: [...base],
        message: `ya hay una perturbación de «${target}» para el SKU «${sku}» en este escenario`,
      },
    ];
  }
  seenPairs.add(key);
  return [];
}
