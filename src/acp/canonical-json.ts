import { isRecord } from '../schema/rules/safe-read.js';

/**
 * Forma canónica de un valor JSON ya parseado: claves ordenadas, sin espacios. Sirve para comparar
 * el cuerpo de dos peticiones (RFC §6.2). Como trabaja sobre el resultado de `JSON.parse`, `1.0` y
 * `1` ya son el mismo número, y `null` sigue distinto de una clave ausente.
 */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if (isRecord(value)) {
    const entries = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}
