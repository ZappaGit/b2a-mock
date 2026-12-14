import { describe, expect, it } from 'vitest';
import { formatPath } from '../../../src/load/format-issues.js';
import { checkTaxCurrency } from '../../../src/schema/rules/tax-currency.js';
import { definitionWith, validDefinition } from '../../helpers/definition-factory.js';

function located(raw: unknown) {
  return checkTaxCurrency(raw).map((issue) => ({
    path: formatPath(issue.path),
    message: issue.message,
  }));
}

const US_TAX = { jurisdiction: 'US', type: 'SALES_TAX', rate_percent: 7, prices_include_tax: false };

describe('checkTaxCurrency', () => {
  it('no reporta nada con IVA español y euros', () => {
    expect(located(validDefinition())).toEqual([]);
  });

  it('reporta la moneda de un producto incoherente con el IVA español', () => {
    const issues = located(definitionWith([['products', 0, 'price', 'currency'], 'USD']));

    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('products[0].price.currency');
    expect(issues[0]?.message).toContain('USD');
    expect(issues[0]?.message).toContain('EUR');
    expect(issues[0]?.message).toContain('VAT');
    expect(issues[0]?.message).toContain('ES');
  });

  it('reporta el coste de envío en otra moneda', () => {
    const issues = located(definitionWith([['policies', 'shipping', 'cost', 'currency'], 'USD']));

    expect(issues.map((issue) => issue.path)).toEqual(['policies.shipping.cost.currency']);
  });

  it('reporta un tipo de impuesto que no corresponde a la jurisdicción', () => {
    const issues = located(definitionWith([['tax', 'type'], 'SALES_TAX']));

    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('tax.type');
    expect(issues[0]?.message).toContain('SALES_TAX');
    expect(issues[0]?.message).toContain('ES');
  });

  it('acepta Estados Unidos con SALES_TAX y dólares', () => {
    const raw = definitionWith(
      [['tax'], US_TAX],
      [['products', 0, 'price', 'currency'], 'USD'],
      [['policies', 'shipping', 'cost', 'currency'], 'USD'],
    );

    expect(located(raw)).toEqual([]);
  });

  it('reporta una jurisdicción fuera de la tabla', () => {
    const issues = located(definitionWith([['tax', 'jurisdiction'], 'ZZ']));

    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('tax.jurisdiction');
    expect(issues[0]?.message).toContain('ZZ');
    expect(issues[0]?.message).toContain('tabla');
  });

  it('trata como fuera de tabla un nombre heredado del prototipo', () => {
    const issues = located(definitionWith([['tax', 'jurisdiction'], 'constructor']));

    expect(issues.map((issue) => issue.path)).toEqual(['tax.jurisdiction']);
  });

  it('con impuesto NONE no contrasta la moneda con la jurisdicción y acepta una sola moneda', () => {
    const raw = definitionWith(
      [['tax', 'type'], 'NONE'],
      [['products', 0, 'price', 'currency'], 'USD'],
      [['policies', 'shipping', 'cost', 'currency'], 'USD'],
    );

    expect(located(raw)).toEqual([]);
  });

  it('con impuesto NONE exige una sola moneda y señala la que difiere', () => {
    const raw = definitionWith(
      [['tax', 'type'], 'NONE'],
      [['products', 0, 'price', 'currency'], 'USD'],
    );

    const issues = located(raw);

    expect(issues.map((issue) => issue.path)).toEqual(['policies.shipping.cost.currency']);
    expect(issues[0]?.message).toContain('una sola moneda');
  });

  it('reporta a la vez todos los campos incoherentes', () => {
    const second = { ...(validDefinition().products as object[])[0], sku: 'DEMO-002' };
    const raw = definitionWith(
      [['products'], [{ ...second, price: { amount: 1, currency: 'USD' } }, { ...second, price: { amount: 2, currency: 'GBP' } }]],
      [['policies', 'shipping', 'cost', 'currency'], 'USD'],
    );

    expect(located(raw).map((issue) => issue.path)).toEqual([
      'products[0].price.currency',
      'products[1].price.currency',
      'policies.shipping.cost.currency',
    ]);
  });

  it.each(['texto', null, { tax: 5 }, { tax: { type: 'VAT' } }])(
    'no lanza con una entrada mal formada: %j',
    (raw) => {
      expect(located(raw)).toEqual([]);
    },
  );
});
