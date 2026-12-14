import type { PathSegment } from '../../load/format-issues.js';

export type UnknownRecord = Readonly<Record<string, unknown>>;

export function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asRecord(value: unknown): UnknownRecord | undefined {
  return isRecord(value) ? value : undefined;
}

export function asArray(value: unknown): readonly unknown[] | undefined {
  return Array.isArray(value) ? (value as readonly unknown[]) : undefined;
}

export function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function step(node: unknown, segment: PathSegment): unknown {
  if (typeof segment === 'number') {
    return asArray(node)?.[segment];
  }
  const record = asRecord(node);
  return record !== undefined && Object.hasOwn(record, segment) ? record[segment] : undefined;
}

/** Navega una ruta sobre datos no confiables sin lanzar y sin leer el prototipo. */
export function dig(value: unknown, ...path: readonly PathSegment[]): unknown {
  return path.reduce<unknown>(step, value);
}

/** Rutas `['products', i, ...tail]` de cada producto presente: las reglas que recorren productos las comparten. */
export function productPaths(raw: unknown, ...tail: readonly PathSegment[]): PathSegment[][] {
  const products = asArray(dig(raw, 'products')) ?? [];
  return products.map((_product, index) => ['products', index, ...tail]);
}
