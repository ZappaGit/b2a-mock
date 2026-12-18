import { describe, expect, it } from 'vitest';
import { createCheckoutCore, SESSION_TTL_MS } from '../../../src/acp/checkout-core.js';
import type { Definition } from '../../../src/schema/definition.js';
import { loadValidDefinition } from '../../helpers/fixtures.js';

async function shopDefinition(overrides: Partial<Definition['tax']> = {}): Promise<Definition> {
  const base = await loadValidDefinition();
  const template = base.products[0]!;
  const product = (sku: string, amount: number, availability: string) => ({
    ...template,
    sku,
    name: `Producto ${sku}`,
    price: { amount, currency: 'EUR' },
    availability: `https://schema.org/${availability}`,
  });
  return {
    ...base,
    tax: { ...base.tax, jurisdiction: 'ES', type: 'VAT', rate_percent: 21, prices_include_tax: false, ...overrides },
    checkout: { approval_mode: 'auto', idempotency: { header: 'Idempotency-Key' } },
    products: [
      product('CAFE-A', 6.9, 'InStock'),
      product('CAFE-B', 24.5, 'InStock'),
      product('CAFE-OUT', 7.2, 'OutOfStock'),
      product('CAFE-BACK', 112, 'BackOrder'),
    ],
  };
}

function coreAt(definition: Definition, startMs = 0) {
  let now = startMs;
  const core = createCheckoutCore({ definition, now: () => now });
  return { core, advance: (ms: number) => (now += ms) };
}

describe('núcleo de sesiones de checkout', () => {
  it('calcula subtotal, impuesto redondeado una vez y total en céntimos', async () => {
    const { core } = coreAt(await shopDefinition());

    const result = core.create(['CAFE-A'], 'EUR');

    expect(result).toMatchObject({ ok: true, value: { id: 'cs_1', subtotalMinor: 690, taxMinor: 145, totalMinor: 835 } });
  });

  it('redondea el impuesto sobre el subtotal, no línea a línea', async () => {
    const { core } = coreAt(await shopDefinition());

    const result = core.create(['CAFE-A', 'CAFE-B'], 'EUR');

    // subtotal 3140; impuesto round(3140 × 21 / 100) = round(659.4) = 659
    expect(result).toMatchObject({ ok: true, value: { subtotalMinor: 3140, taxMinor: 659, totalMinor: 3799 } });
  });

  it('numera las sesiones en orden: cs_1, cs_2', async () => {
    const { core } = coreAt(await shopDefinition());

    core.create(['CAFE-A'], 'EUR');
    const second = core.create(['CAFE-A'], 'EUR');

    expect(second).toMatchObject({ ok: true, value: { id: 'cs_2' } });
  });

  it('rechaza una moneda distinta de la del negocio, señalando $.currency', async () => {
    const { core } = coreAt(await shopDefinition());

    const result = core.create(['CAFE-A'], 'USD');

    expect(result).toMatchObject({ ok: false, problem: { code: 'currency_mismatch', param: '$.currency' } });
  });

  it('rechaza un artículo que no existe en el catálogo, señalando su posición', async () => {
    const { core } = coreAt(await shopDefinition());

    const result = core.create(['CAFE-A', 'NO-EXISTE'], 'EUR');

    expect(result).toMatchObject({ ok: false, problem: { code: 'item_not_found', index: 1 } });
  });

  it('deja la sesión en not_ready_for_payment con out_of_stock si un artículo está agotado', async () => {
    const { core } = coreAt(await shopDefinition());

    const result = core.create(['CAFE-A', 'CAFE-OUT'], 'EUR');

    expect(result).toMatchObject({
      ok: true,
      value: { status: 'not_ready_for_payment', blockers: [{ kind: 'out_of_stock', sku: 'CAFE-OUT' }] },
    });
  });

  it('marca los pedidos bajo pedido como limited_availability sin venderlos listos', async () => {
    const { core } = coreAt(await shopDefinition());

    const result = core.create(['CAFE-BACK'], 'EUR');

    expect(result).toMatchObject({
      ok: true,
      value: { status: 'not_ready_for_payment', blockers: [{ kind: 'limited_availability', sku: 'CAFE-BACK' }] },
    });
  });

  it('devuelve la sesión guardada por su id, o nada si no existe', async () => {
    const { core } = coreAt(await shopDefinition());
    core.create(['CAFE-A'], 'EUR');

    expect(core.get('cs_1')).toMatchObject({ id: 'cs_1', status: 'ready_for_payment' });
    expect(core.get('cs_99')).toBeUndefined();
  });

  it('marca la sesión como expirada cuando pasa el tiempo de vida', async () => {
    const { core, advance } = coreAt(await shopDefinition());
    core.create(['CAFE-A'], 'EUR');

    advance(SESSION_TTL_MS);

    expect(core.get('cs_1')).toMatchObject({ status: 'expired' });
  });

  it('se niega a arrancar con precios que incluyen impuesto, en lugar de calcularlo mal', async () => {
    const definition = await shopDefinition({ prices_include_tax: true });

    expect(() => createCheckoutCore({ definition, now: () => 0 })).toThrow('prices_include_tax');
  });

  it('exige aprobación para cualquier pedido con approval_mode manual', async () => {
    const base = await shopDefinition();
    const { core } = coreAt({ ...base, checkout: { approval_mode: 'manual', idempotency: { header: 'Idempotency-Key' } } });

    const result = core.create(['CAFE-A'], 'EUR');

    expect(result).toMatchObject({ ok: true, value: { status: 'pending_approval', approvalRequired: true } });
  });

  it('con umbral, un total igual al umbral no exige aprobación; uno mayor sí', async () => {
    // El total de un café con IVA es 835 céntimos: umbral exacto de 8,35 € y de 8,34 €.
    const base = await shopDefinition();
    const at = { ...base, checkout: { approval_mode: 'threshold', approval_threshold: { amount: 8.35, currency: 'EUR' }, idempotency: { header: 'Idempotency-Key' } } };
    const below = { ...base, checkout: { approval_mode: 'threshold', approval_threshold: { amount: 8.34, currency: 'EUR' }, idempotency: { header: 'Idempotency-Key' } } };

    expect(coreAt(at).core.create(['CAFE-A'], 'EUR')).toMatchObject({ ok: true, value: { status: 'ready_for_payment' } });
    expect(coreAt(below).core.create(['CAFE-A'], 'EUR')).toMatchObject({ ok: true, value: { status: 'pending_approval' } });
  });

  it('completa una sesión lista y devuelve el pedido con id determinista', async () => {
    const { core } = coreAt(await shopDefinition());
    core.create(['CAFE-A'], 'EUR');

    const result = core.complete('cs_1');

    expect(result).toMatchObject({
      ok: true,
      value: { status: 'completed', order: { id: 'ord_1', checkoutSessionId: 'cs_1' } },
    });
    expect(core.get('cs_1')).toMatchObject({ status: 'completed' });
  });

  it('no completa una sesión que necesita aprobación y lo indica', async () => {
    const base = await shopDefinition();
    const { core } = coreAt({ ...base, checkout: { approval_mode: 'manual', idempotency: { header: 'Idempotency-Key' } } });
    core.create(['CAFE-A'], 'EUR');

    expect(core.complete('cs_1')).toEqual({ ok: false, reason: 'approval_required', sessionId: 'cs_1' });
    expect(core.get('cs_1')).toMatchObject({ status: 'pending_approval' });
  });

  it('rechaza un segundo complete sobre una sesión ya completada', async () => {
    const { core } = coreAt(await shopDefinition());
    core.create(['CAFE-A'], 'EUR');
    core.complete('cs_1');

    expect(core.complete('cs_1')).toEqual({ ok: false, reason: 'already_completed', sessionId: 'cs_1' });
  });

  it('rechaza completar una sesión caducada', async () => {
    const { core, advance } = coreAt(await shopDefinition());
    core.create(['CAFE-A'], 'EUR');
    advance(SESSION_TTL_MS);

    expect(core.complete('cs_1')).toEqual({ ok: false, reason: 'expired', sessionId: 'cs_1' });
  });

  it('rechaza completar con artículos agotados y una sesión inexistente', async () => {
    const { core } = coreAt(await shopDefinition());
    core.create(['CAFE-OUT'], 'EUR');

    expect(core.complete('cs_1')).toEqual({ ok: false, reason: 'not_ready', sessionId: 'cs_1' });
    expect(core.complete('cs_99')).toEqual({ ok: false, reason: 'not_found', sessionId: 'cs_99' });
  });
});
