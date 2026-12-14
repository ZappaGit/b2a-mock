import { evaluatePoint, exitCodeFor } from '../../audit/evaluate.js';
import { readArtifacts } from '../../audit/read-artifacts.js';
import {
  ADJUSTED_POINTS_SOURCE,
  buildReport,
  renderJsonReport,
  renderTextReport,
} from '../../audit/report.js';
import { resolvePoints, type ResolvedPoints } from '../../audit/resolve-points.js';
import { formatIssue } from '../../load/format-issues.js';
import { validateDefinitionFile } from '../../load/validate-definition.js';
import { ExitCode } from '../exit-codes.js';
import type { Output } from '../output.js';
import { reportValidation } from './report-validation.js';

export type AuditFormat = 'text' | 'json';

export interface AuditOptions {
  readonly format: AuditFormat;
  readonly definition?: string;
}

interface LoadedPoints extends ResolvedPoints {
  readonly definitionWarnings: readonly string[];
}

/** Sin definición se usan los 8 puntos por defecto; con definición se aplica su sección `audit`. */
async function loadPoints(definitionPath: string | undefined, output: Output): Promise<LoadedPoints | undefined> {
  if (definitionPath === undefined) {
    return { ...resolvePoints(undefined), definitionWarnings: [] };
  }
  const validation = await validateDefinitionFile(definitionPath);
  if (validation.definition === undefined || validation.issues.length > 0) {
    reportValidation(definitionPath, validation, output);
    return undefined;
  }
  return {
    ...resolvePoints(validation.definition.audit),
    definitionWarnings: validation.warnings.map(formatIssue),
  };
}

export async function runAudit(directory: string, options: AuditOptions, output: Output): Promise<ExitCode> {
  const loaded = await loadPoints(options.definition, output);
  if (loaded === undefined) {
    return ExitCode.Failed;
  }
  const bundle = await readArtifacts(directory);
  const report = buildReport(
    loaded.points.map((point) => evaluatePoint(point, bundle)),
    {
      disabledPoints: loaded.disabledPoints,
      definitionWarnings: loaded.definitionWarnings,
      ...(loaded.customized ? { pointsSource: ADJUSTED_POINTS_SOURCE } : {}),
    },
  );
  const lines = options.format === 'json' ? [renderJsonReport(report)] : renderTextReport(report, directory);

  lines.forEach((line) => output.out(line));
  return exitCodeFor(report.summary);
}
