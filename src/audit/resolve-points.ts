import type { AuditSection } from '../schema/audit.js';
import { compileCheck } from './checks/declarative.js';
import { DEFAULT_POINTS } from './default-points.js';
import type { AuditPoint, Severity } from './types.js';

const DEFAULT_SEVERITY: Severity = 'fail';

type Override = NonNullable<AuditSection['overrides']>[number];
type CustomPoint = NonNullable<AuditSection['points']>[number];

export interface ResolvedPoints {
  readonly points: readonly AuditPoint[];
  readonly disabledPoints: readonly string[];
  /** True si la definición cambia algo respecto a los 8 puntos por defecto. */
  readonly customized: boolean;
}

function withSeverity(point: AuditPoint, overrides: readonly Override[]): AuditPoint {
  const severity = overrides.find((override) => override.id === point.id)?.severity;
  return severity === undefined ? point : { ...point, severity };
}

function toAuditPoint(spec: CustomPoint): AuditPoint {
  return {
    id: spec.id,
    title: spec.title,
    severity: spec.severity ?? DEFAULT_SEVERITY,
    recommendation: spec.recommendation,
    checks: spec.checks.map(compileCheck),
  };
}

/** Aplica la sección `audit` de la definición sobre los 8 puntos por defecto, sin modificarlos. */
export function resolvePoints(section: AuditSection | undefined): ResolvedPoints {
  const overrides = section?.overrides ?? [];
  const custom = section?.points ?? [];
  const disabledPoints = overrides.filter((override) => override.enabled === false).map((override) => override.id);
  const defaults = DEFAULT_POINTS.filter((point) => !disabledPoints.includes(point.id)).map((point) =>
    withSeverity(point, overrides),
  );
  return {
    points: [...defaults, ...custom.map(toAuditPoint)],
    disabledPoints,
    customized: overrides.length > 0 || custom.length > 0,
  };
}
