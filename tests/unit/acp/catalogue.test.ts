import { describe, expect, it } from 'vitest';
import { buildCatalogue, availabilityName } from '../../../src/acp/catalogue.js';
import { toMinorUnits } from '../../../src/acp/minor-units.js';
import { loadValidDefinition } from '../../helpers/fixtures.js';

describe('catálogo de la sesión a partir de la definición', () => {
  it('indexa cada producto por SKU con el importe en unidades menores', async () => {
    const definition = await loadValidDefinition();
    const product = definition.products[0]!;

    const entry = buildCatalogue(definition).get(product.sku);

    expect(entry?.unitAmountMinor).toBe(toMinorUnits(product.price.amount));
    expect(entry?.currency).toBe(product.price.currency);
    expect(entry?.name).toBe(product.name);
  });

  it('extrae el nombre de disponibilidad de la URL de schema.org', () => {
    expect(availabilityName('https://schema.org/LimitedAvailability')).toBe('LimitedAvailability');
  });
});
