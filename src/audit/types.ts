import type { ArtifactFileName } from '../build/artifact-names.js';

export type AuditStatus = 'pass' | 'warn' | 'fail' | 'no_aplica_fase_1';

/** Estado que recibe un punto cuando alguna de sus comprobaciones falla. */
export type Severity = 'fail' | 'warn';

/** Contenido de los ficheros generados. Un fichero ausente simplemente no aparece. */
export interface ArtifactBundle {
  readonly files: Readonly<Partial<Record<ArtifactFileName, string>>>;
}

export interface CheckOutcome {
  readonly passed: boolean;
  /** Evidencia si la comprobación se cumple; descripción del problema si no. */
  readonly message: string;
}

export type Check = (bundle: ArtifactBundle) => readonly CheckOutcome[];

export interface AuditPoint {
  readonly id: string;
  readonly title: string;
  readonly severity: Severity;
  readonly recommendation: string;
  readonly checks: readonly Check[];
  /** Si existe, el punto no se puede comprobar con ficheros estáticos en la fase 1. */
  readonly notApplicableReason?: string;
}

export interface PointResult {
  readonly id: string;
  readonly title: string;
  readonly status: AuditStatus;
  readonly evidence: readonly string[];
  readonly problems: readonly string[];
  readonly recommendation: string;
  readonly reason?: string;
}

export interface AuditSummary {
  readonly total: number;
  /** Puntos que se han podido comprobar: todos menos los no aplicables. */
  readonly comprobables: number;
  readonly pass: number;
  readonly warn: number;
  readonly fail: number;
  readonly notApplicable: number;
}
