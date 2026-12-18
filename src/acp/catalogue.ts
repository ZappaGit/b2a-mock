import type { Definition } from '../schema/definition.js';
import { toMinorUnits } from './minor-units.js';

export interface CatalogueEntry {
  readonly sku: string;
  readonly name: string;
  readonly description: string;
  readonly unitAmountMinor: number;
  /** ISO 4217 en mayúsculas, tal como está en la definición. */
  readonly currency: string;
  /** Nombre del miembro de schema.org, p. ej. `InStock`. */
  readonly availability: string;
}

const SCHEMA_ORG_PREFIX = /^https:\/\/schema\.org\//;

/** La definición ya exige una URL de schema.org (regla D2), así que basta con quitar el prefijo. */
export function availabilityName(url: string): string {
  return url.replace(SCHEMA_ORG_PREFIX, '');
}

export function buildCatalogue(definition: Definition): ReadonlyMap<string, CatalogueEntry> {
  return new Map(
    definition.products.map((product) => [
      product.sku,
      {
        sku: product.sku,
        name: product.name,
        description: product.description,
        unitAmountMinor: toMinorUnits(product.price.amount),
        currency: product.price.currency,
        availability: availabilityName(product.availability),
      },
    ]),
  );
}
