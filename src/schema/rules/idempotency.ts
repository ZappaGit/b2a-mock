import type { ValidationIssue } from '../../load/format-issues.js';
import { asRecord, asString, dig } from './safe-read.js';

/** Regla D2.c: la clave de idempotencia no puede definirse en cabecera y cuerpo a la vez. */
export function checkIdempotency(raw: unknown): ValidationIssue[] {
  const header = asString(dig(raw, 'checkout', 'idempotency', 'header'));
  const bodyField = asString(dig(raw, 'checkout', 'idempotency', 'body_field'));
  if (header === undefined || bodyField === undefined) {
    return [];
  }
  return [
    {
      path: ['checkout', 'idempotency', 'body_field'],
      message: `la clave de idempotencia ya está definida en la cabecera «${header}»; no puede definirse también en el cuerpo («${bodyField}»)`,
    },
  ];
}

/** Aviso, no error: un checkout sin clave de idempotencia es válido pero poco seguro. */
export function idempotencyWarnings(raw: unknown): ValidationIssue[] {
  if (asRecord(dig(raw, 'checkout')) === undefined) {
    return [];
  }
  const header = asString(dig(raw, 'checkout', 'idempotency', 'header'));
  const bodyField = asString(dig(raw, 'checkout', 'idempotency', 'body_field'));
  if (header !== undefined || bodyField !== undefined) {
    return [];
  }
  return [
    {
      path: ['checkout', 'idempotency'],
      message: 'no se define ninguna clave de idempotencia (cabecera o cuerpo)',
    },
  ];
}
