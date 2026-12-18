import { checkApprovalThreshold } from '../schema/rules/approval-threshold.js';
import { checkAuditSection } from '../schema/rules/audit-section.js';
import { checkEnumReferences } from '../schema/rules/enum-references.js';
import { checkIdempotency, idempotencyWarnings } from '../schema/rules/idempotency.js';
import { checkSameOrigin } from '../schema/rules/same-origin.js';
import { checkScenarios } from '../schema/rules/scenarios.js';
import { checkTaxCurrency } from '../schema/rules/tax-currency.js';
import { validateStructure, type Definition } from '../schema/definition.js';
import { formatPath, type ValidationIssue } from './format-issues.js';
import { parseDefinition, type LineLocator } from './parse-definition.js';
import { readInputFile } from './read-input-file.js';

/** Máximo de errores que se localizan y se informan; el resto solo se cuenta. */
const MAX_REPORTED_ISSUES = 100;

export interface DefinitionValidation {
  readonly issues: readonly ValidationIssue[];
  /** Errores que no se informan por superar el máximo; `issues.length + omittedIssues` es el total. */
  readonly omittedIssues: number;
  readonly warnings: readonly ValidationIssue[];
  readonly definition?: Definition;
}

const NO_LINE = Number.MAX_SAFE_INTEGER;

function runRules(raw: unknown): ValidationIssue[] {
  return [
    ...checkAuditSection(raw),
    ...checkTaxCurrency(raw),
    ...checkIdempotency(raw),
    ...checkEnumReferences(raw),
    ...checkSameOrigin(raw),
    ...checkScenarios(raw),
    ...checkApprovalThreshold(raw),
  ];
}

function withLine(issue: ValidationIssue, locateLine: LineLocator): ValidationIssue {
  if (issue.line !== undefined) {
    return issue;
  }
  const line = locateLine(issue.path);
  return line === undefined ? issue : { ...issue, line };
}

function compareIssues(a: ValidationIssue, b: ValidationIssue): number {
  return (
    (a.line ?? NO_LINE) - (b.line ?? NO_LINE) ||
    formatPath(a.path).localeCompare(formatPath(b.path)) ||
    a.message.localeCompare(b.message)
  );
}

function withoutDuplicates(issues: readonly ValidationIssue[]): ValidationIssue[] {
  const byKey = new Map(issues.map((issue) => [`${formatPath(issue.path)}|${issue.message}`, issue]));
  return [...byKey.values()];
}

interface FinalizedIssues {
  readonly issues: ValidationIssue[];
  readonly omitted: number;
}

/**
 * Quita repetidos, se queda con los primeros problemas, localiza su línea y fija un orden estable.
 * Acotar antes de localizar importa: cada búsqueda de línea recorre el mapa entero, así que localizar
 * decenas de miles de errores costaba tiempo cuadrático.
 */
function finalize(issues: readonly ValidationIssue[], locateLine: LineLocator): FinalizedIssues {
  const unique = withoutDuplicates(issues);
  const reported = unique
    .slice(0, MAX_REPORTED_ISSUES)
    .map((issue) => withLine(issue, locateLine))
    .toSorted(compareIssues);
  return { issues: reported, omitted: unique.length - reported.length };
}

export function validateDefinitionSource(source: string): DefinitionValidation {
  const parsed = parseDefinition(source);
  if (!parsed.ok) {
    return { issues: parsed.issues, warnings: [], omittedIssues: 0 };
  }
  const structure = validateStructure(parsed.value);
  const structuralIssues = structure.ok ? [] : structure.issues;
  const { issues, omitted } = finalize([...structuralIssues, ...runRules(parsed.value)], parsed.locateLine);
  const warnings = finalize(idempotencyWarnings(parsed.value), parsed.locateLine).issues;

  return structure.ok && issues.length === 0
    ? { issues, warnings, omittedIssues: omitted, definition: structure.definition }
    : { issues, warnings, omittedIssues: omitted };
}

export async function validateDefinitionFile(path: string): Promise<DefinitionValidation> {
  return validateDefinitionSource(await readInputFile(path));
}
