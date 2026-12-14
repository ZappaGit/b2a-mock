export interface JurisdictionTaxProfile {
  readonly currency: string;
  readonly taxTypes: readonly string[];
}

/**
 * SUPUESTO PROPIO del proyecto, no normativa verificada: relación mínima entre jurisdicción,
 * tipo de impuesto y moneda de referencia. Sirve solo para detectar incoherencias evidentes
 * en datos sintéticos (p. ej. IVA español con precios en USD).
 */
const JURISDICTION_TAX_PROFILES: Readonly<Record<string, JurisdictionTaxProfile>> = {
  ES: { currency: 'EUR', taxTypes: ['VAT'] },
  FR: { currency: 'EUR', taxTypes: ['VAT'] },
  DE: { currency: 'EUR', taxTypes: ['VAT'] },
  IT: { currency: 'EUR', taxTypes: ['VAT'] },
  PT: { currency: 'EUR', taxTypes: ['VAT'] },
  GB: { currency: 'GBP', taxTypes: ['VAT'] },
  US: { currency: 'USD', taxTypes: ['SALES_TAX'] },
  CA: { currency: 'CAD', taxTypes: ['GST'] },
};

export const SUPPORTED_JURISDICTIONS: readonly string[] = Object.keys(JURISDICTION_TAX_PROFILES);

export function findJurisdictionProfile(jurisdiction: string): JurisdictionTaxProfile | undefined {
  return Object.hasOwn(JURISDICTION_TAX_PROFILES, jurisdiction)
    ? JURISDICTION_TAX_PROFILES[jurisdiction]
    : undefined;
}
