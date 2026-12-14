import { BUILTIN_POINT_IDS, NOT_APPLICABLE_POINT_IDS } from '../../audit/builtin-ids.js';
import type { PathSegment, ValidationIssue } from '../../load/format-issues.js';
import { asArray, asString, dig } from './safe-read.js';

const BUILTIN_IDS: readonly string[] = BUILTIN_POINT_IDS;
const NOT_APPLICABLE_IDS: readonly string[] = NOT_APPLICABLE_POINT_IDS;

function idsOf(entries: readonly unknown[]): (string | undefined)[] {
  return entries.map((entry) => asString(dig(entry, 'id')));
}

function overrideIssues(entry: unknown, index: number, ids: readonly (string | undefined)[]): ValidationIssue[] {
  const id = ids[index];
  if (id === undefined) {
    return [];
  }
  const at = (...path: readonly PathSegment[]) => ['audit', 'overrides', index, ...path];
  if (!BUILTIN_IDS.includes(id)) {
    return [{ path: at('id'), message: `id desconocido «${id}»; ids válidos: ${BUILTIN_IDS.join(', ')}` }];
  }
  if (ids.indexOf(id) < index) {
    return [{ path: at('id'), message: `id duplicado en overrides: «${id}»` }];
  }
  const severity = asString(dig(entry, 'severity'));
  const hasEnabled = typeof dig(entry, 'enabled') === 'boolean';
  if (severity !== undefined && NOT_APPLICABLE_IDS.includes(id)) {
    return [
      {
        path: at('severity'),
        message: `el punto «${id}» no es aplicable en la fase 1: solo se puede desactivar`,
      },
    ];
  }
  if (severity === undefined && !hasEnabled) {
    return [{ path: at(), message: 'el override no tiene efecto: indica enabled o severity' }];
  }
  return [];
}

function customPointIssues(index: number, ids: readonly (string | undefined)[]): ValidationIssue[] {
  const id = ids[index];
  if (id === undefined) {
    return [];
  }
  const path = ['audit', 'points', index, 'id'];
  if (BUILTIN_IDS.includes(id)) {
    return [{ path, message: `el id «${id}» coincide con un punto por defecto; elige otro` }];
  }
  if (ids.indexOf(id) < index) {
    return [{ path, message: `id duplicado entre los puntos propios: «${id}»` }];
  }
  return [];
}

/** Valida la coherencia de la sección `audit`: ids conocidos, sin repetir y sin cambios imposibles. */
export function checkAuditSection(raw: unknown): ValidationIssue[] {
  const overrides = asArray(dig(raw, 'audit', 'overrides')) ?? [];
  const points = asArray(dig(raw, 'audit', 'points')) ?? [];
  const overrideIds = idsOf(overrides);
  const pointIds = idsOf(points);
  return [
    ...overrides.flatMap((entry, index) => overrideIssues(entry, index, overrideIds)),
    ...points.flatMap((_entry, index) => customPointIssues(index, pointIds)),
  ];
}
