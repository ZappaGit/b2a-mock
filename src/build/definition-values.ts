import type { Definition } from '../schema/definition.js';

/** Origen (esquema, host y puerto) del negocio: base de las URL que generan los emisores. */
export function businessOrigin(definition: Definition): string {
  return new URL(definition.business.url).origin;
}

/** Importe con 2 decimales, igual en todos los ficheros generados. */
export function formatAmount(amount: number): string {
  return amount.toFixed(2);
}
