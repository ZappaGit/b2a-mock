import { formatIssue } from '../../load/format-issues.js';
import type { DefinitionValidation } from '../../load/validate-definition.js';
import type { Output } from '../output.js';

function errorCountLabel(count: number, file: string): string {
  return `${count} ${count === 1 ? 'error' : 'errores'} en ${file}`;
}

/** Escribe avisos y errores por stderr. Devuelve true si no hay errores. */
export function reportValidation(file: string, validation: DefinitionValidation, output: Output): boolean {
  validation.warnings.forEach((warning) => output.err(`aviso: ${formatIssue(warning)}`));
  if (validation.issues.length === 0) {
    return true;
  }
  validation.issues.forEach((issue) => output.err(formatIssue(issue)));
  if (validation.omittedIssues > 0) {
    output.err(`… y ${validation.omittedIssues} errores más sin mostrar`);
  }
  output.err(errorCountLabel(validation.issues.length + validation.omittedIssues, file));
  return false;
}
