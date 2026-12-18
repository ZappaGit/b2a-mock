/**
 * Conversión de importes a unidades menores (RFC: «Amounts MUST be integers in minor units»).
 *
 * SUPUESTO: todas las monedas que admite `checkTaxCurrency` (EUR, GBP, USD, CAD) tienen dos decimales,
 * así que el exponente es fijo. Si se añade una moneda sin dos decimales (JPY, por ejemplo), esta
 * función debe cambiar: no hay tabla ISO de exponentes.
 */
const MINOR_UNITS_PER_MAJOR = 100;

/** Redondea, no trunca: `0.29 * 100` vale `28.999…` en coma flotante. */
export function toMinorUnits(amount: number): number {
  return Math.round(amount * MINOR_UNITS_PER_MAJOR);
}

/** ACP escribe las monedas en minúsculas (`"currency": "usd"` en los ejemplos fijados a 7fdd78df). */
export function acpCurrency(isoCode: string): string {
  return isoCode.toLowerCase();
}
