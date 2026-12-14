import { ExitCode } from '../cli/exit-codes.js';
import type {
  ArtifactBundle,
  AuditPoint,
  AuditStatus,
  AuditSummary,
  PointResult,
} from './types.js';

function countStatus(results: readonly PointResult[], status: AuditStatus): number {
  return results.filter((result) => result.status === status).length;
}

/** Evalúa un punto. Un punto no aplicable no ejecuta ninguna comprobación y nunca cuenta como aprobado. */
export function evaluatePoint(point: AuditPoint, bundle: ArtifactBundle): PointResult {
  const base = { id: point.id, title: point.title, recommendation: point.recommendation };
  if (point.notApplicableReason !== undefined) {
    return {
      ...base,
      status: 'no_aplica_fase_1',
      evidence: [],
      problems: [],
      reason: point.notApplicableReason,
    };
  }
  const outcomes = point.checks.flatMap((check) => check(bundle));
  const problems = outcomes.filter((outcome) => !outcome.passed).map((outcome) => outcome.message);
  const evidence = outcomes.filter((outcome) => outcome.passed).map((outcome) => outcome.message);
  return { ...base, status: problems.length === 0 ? 'pass' : point.severity, evidence, problems };
}

export function summarize(results: readonly PointResult[]): AuditSummary {
  const notApplicable = countStatus(results, 'no_aplica_fase_1');
  return {
    total: results.length,
    comprobables: results.length - notApplicable,
    pass: countStatus(results, 'pass'),
    warn: countStatus(results, 'warn'),
    fail: countStatus(results, 'fail'),
    notApplicable,
  };
}

/** Solo un `fail` hace fallar la auditoría: los avisos y los puntos no aplicables no cuentan. */
export function exitCodeFor(summary: AuditSummary): ExitCode {
  return summary.fail > 0 ? ExitCode.Failed : ExitCode.Ok;
}
