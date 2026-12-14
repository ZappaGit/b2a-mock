import { summarize } from './evaluate.js';
import type { AuditStatus, AuditSummary, PointResult } from './types.js';

const POINTS_SOURCE = 'supuesto-propio';
export const ADJUSTED_POINTS_SOURCE = 'supuesto-propio-ajustado-por-definicion';

/** De dónde sale la lista de puntos: los 8 por defecto, o esos mismos ajustados por la definición. */
type PointsSource = typeof POINTS_SOURCE | typeof ADJUSTED_POINTS_SOURCE;

export interface AuditReport {
  readonly pointsSource: PointsSource;
  readonly points: readonly PointResult[];
  readonly summary: AuditSummary;
  readonly disabledPoints: readonly string[];
  readonly definitionWarnings: readonly string[];
}

export interface ReportExtras {
  readonly disabledPoints?: readonly string[];
  readonly definitionWarnings?: readonly string[];
  readonly pointsSource?: PointsSource;
}

const JSON_FORMAT_VERSION = 1;
const DETAIL_INDENT = '      ';
const DISCLAIMER = 'no es una norma ni declara conformidad con ningún protocolo (ver README)';
const SOURCE_NOTICES: Readonly<Record<PointsSource, string>> = {
  [POINTS_SOURCE]: `Lista de puntos: supuesto propio del proyecto; ${DISCLAIMER}`,
  [ADJUSTED_POINTS_SOURCE]: `Lista de puntos: los 8 por defecto (supuesto propio), ajustada por la definición; ${DISCLAIMER}`,
};

const LABELS: Readonly<Record<AuditStatus, string>> = {
  pass: '[PASS]',
  warn: '[AVISO]',
  fail: '[FALLO]',
  no_aplica_fase_1: '[NO APLICA FASE 1]',
};
const LABEL_WIDTH = Math.max(...Object.values(LABELS).map((label) => label.length)) + 2;

export function buildReport(points: readonly PointResult[], extras: ReportExtras = {}): AuditReport {
  return {
    pointsSource: extras.pointsSource ?? POINTS_SOURCE,
    points,
    summary: summarize(points),
    disabledPoints: extras.disabledPoints ?? [],
    definitionWarnings: extras.definitionWarnings ?? [],
  };
}

function pointLines(result: PointResult, index: number): string[] {
  const needsAdvice = result.status === 'warn' || result.status === 'fail';
  return [
    `${LABELS[result.status].padEnd(LABEL_WIDTH)}${index + 1}. ${result.title} (${result.id})`,
    ...(result.reason === undefined ? [] : [`${DETAIL_INDENT}motivo: ${result.reason}`]),
    ...result.evidence.map((evidence) => `${DETAIL_INDENT}evidencia: ${evidence}`),
    ...result.problems.map((problem) => `${DETAIL_INDENT}problema: ${problem}`),
    ...(needsAdvice ? [`${DETAIL_INDENT}recomendación: ${result.recommendation}`] : []),
  ];
}

function summaryLine(summary: AuditSummary): string {
  return (
    `Resumen: ${summary.pass} de ${summary.comprobables} comprobables aprobados | ` +
    `${summary.warn} avisos | ${summary.fail} fallos | ${summary.notApplicable} no aplican en fase 1`
  );
}

export function renderTextReport(report: AuditReport, directory: string): string[] {
  return [
    `b2a audit — carpeta: ${directory}`,
    SOURCE_NOTICES[report.pointsSource],
    ...report.points.flatMap(pointLines),
    summaryLine(report.summary),
    ...(report.disabledPoints.length === 0
      ? []
      : [`Puntos desactivados: ${report.disabledPoints.join(', ')}`]),
    ...report.definitionWarnings.map((warning) => `aviso de la definición: ${warning}`),
  ];
}

function jsonPoint(result: PointResult) {
  return {
    id: result.id,
    title: result.title,
    status: result.status,
    evidence: result.evidence,
    problems: result.problems,
    recommendation: result.recommendation,
    ...(result.reason === undefined ? {} : { reason: result.reason }),
  };
}

export function renderJsonReport(report: AuditReport): string {
  const { summary } = report;
  return JSON.stringify(
    {
      formatVersion: JSON_FORMAT_VERSION,
      pointsSource: report.pointsSource,
      points: report.points.map(jsonPoint),
      summary: {
        total: summary.total,
        comprobables: summary.comprobables,
        pass: summary.pass,
        warn: summary.warn,
        fail: summary.fail,
        no_aplica_fase_1: summary.notApplicable,
      },
      disabledPoints: report.disabledPoints,
      definitionWarnings: report.definitionWarnings,
    },
    null,
    2,
  );
}
