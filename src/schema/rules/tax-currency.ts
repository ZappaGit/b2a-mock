import type { PathSegment, ValidationIssue } from '../../load/format-issues.js';
import {
  findJurisdictionProfile,
  SUPPORTED_JURISDICTIONS,
  type JurisdictionTaxProfile,
} from '../tax-currency-table.js';
import { asString, dig, productPaths } from './safe-read.js';

const NO_TAX = 'NONE';

function currencyPaths(raw: unknown): (readonly PathSegment[])[] {
  return [...productPaths(raw, 'price', 'currency'), ['policies', 'shipping', 'cost', 'currency']];
}

function unknownJurisdictionIssue(jurisdiction: string): ValidationIssue {
  return {
    path: ['tax', 'jurisdiction'],
    message: `la jurisdicción «${jurisdiction}» no está en la tabla de jurisdicciones soportadas (${SUPPORTED_JURISDICTIONS.join(', ')})`,
  };
}

function taxTypeIssues(
  taxType: string,
  jurisdiction: string,
  profile: JurisdictionTaxProfile,
): ValidationIssue[] {
  if (profile.taxTypes.includes(taxType)) {
    return [];
  }
  return [
    {
      path: ['tax', 'type'],
      message: `el impuesto ${taxType} no corresponde a la jurisdicción ${jurisdiction}: se espera ${profile.taxTypes.join(' o ')}`,
    },
  ];
}

function currencyIssues(
  raw: unknown,
  taxType: string,
  jurisdiction: string,
  profile: JurisdictionTaxProfile,
): ValidationIssue[] {
  return currencyPaths(raw).flatMap((path): ValidationIssue[] => {
    const currency = asString(dig(raw, ...path));
    if (currency === undefined || currency === profile.currency) {
      return [];
    }
    return [
      {
        path,
        message: `la moneda ${currency} es incoherente con el impuesto ${taxType} de ${jurisdiction}: se espera ${profile.currency}`,
      },
    ];
  });
}

/**
 * Sin impuesto no hay jurisdicción con la que contrastar la moneda, pero los precios y el envío deben
 * usar una sola: de lo contrario el audit marcaría «monedas distintas» en una definición válida.
 */
function singleCurrencyIssues(raw: unknown): ValidationIssue[] {
  const entries = currencyPaths(raw).flatMap((path) => {
    const currency = asString(dig(raw, ...path));
    return currency === undefined ? [] : [{ path, currency }];
  });
  const reference = entries[0]?.currency;
  return entries
    .filter((entry) => entry.currency !== reference)
    .map((entry) => ({
      path: entry.path,
      message: `la moneda ${entry.currency} difiere de ${reference}, la del primer precio: con tax.type ${NO_TAX} debe usarse una sola moneda`,
    }));
}

/** Regla D2.b: la moneda debe ser coherente con el impuesto aplicado. */
export function checkTaxCurrency(raw: unknown): ValidationIssue[] {
  const taxType = asString(dig(raw, 'tax', 'type'));
  if (taxType === NO_TAX) {
    return singleCurrencyIssues(raw);
  }
  const jurisdiction = asString(dig(raw, 'tax', 'jurisdiction'));
  if (taxType === undefined || jurisdiction === undefined) {
    return [];
  }
  const profile = findJurisdictionProfile(jurisdiction);
  if (profile === undefined) {
    return [unknownJurisdictionIssue(jurisdiction)];
  }
  return [
    ...taxTypeIssues(taxType, jurisdiction, profile),
    ...currencyIssues(raw, taxType, jurisdiction, profile),
  ];
}
