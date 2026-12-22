import { describe, expect, it } from 'vitest';
import { createCheckoutCore, SESSION_TTL_MS } from '../../../src/acp/checkout-core.js';
import type { Definition } from '../../../src/schema/definition.js';
import { loadValidDefinition } from '../../helpers/fixtures.js';

async function manualDefinition(): Promise<Definition> {
  const base = await loadValidDefinition();
  const template = base.products[0]!;
  return {
    ...base,
    tax: { ...base.tax, jurisdiction: 'ES', type: 'VAT', rate_percent: 21, prices_include_tax: false },
    checkout: { approval_mode: 'manual', idempotency: { header: 'Idempotency-Key' } },
    products: [
      { ...template, sku: 'CAFE-A', price: { amount: 6.9, currency: 'EUR' }, availability: 'https://schema.org/InStock' },
      { ...template, sku: 'CAFE-OUT', price: { amount: 7.2, currency: 'EUR' }, availability: 'https://schema.org/OutOfStock' },
    ],
  };
}

function coreAt(definition: Definition, startMs = 0) {
  let now = startMs;
  const core = createCheckoutCore({ definition, now: () => now });
  return { core, advance: (ms: number) => (now += ms) };
}

describe('aprobación concedida al núcleo de checkout', () => {
  it('pasa una sesión pendiente de aprobación a lista para pagar, y después se puede completar', async () => {
    const { core } = coreAt(await manualDefinition());
    core.create(['CAFE-A'], 'EUR');

    const approved = core.approve('cs_1');

    expect(approved).toMatchObject({ ok: true, value: { status: 'ready_for_payment', approvalGranted: true } });
    expect(core.complete('cs_1')).toMatchObject({ ok: true, value: { status: 'completed' } });
  });

  it('no cambia el hecho de que el pedido exigía aprobación: approvalRequired sigue siendo verdadero', async () => {
    const { core } = coreAt(await manualDefinition());
    core.create(['CAFE-A'], 'EUR');

    const approved = core.approve('cs_1');

    expect(approved).toMatchObject({ ok: true, value: { approvalRequired: true } });
  });

  it('mantiene not_ready_for_payment si la aprobación llega pero un artículo sigue agotado', async () => {
    const { core } = coreAt(await manualDefinition());
    core.create(['CAFE-OUT'], 'EUR');

    const approved = core.approve('cs_1');

    expect(approved).toMatchObject({ ok: true, value: { status: 'not_ready_for_payment', approvalGranted: true } });
    expect(core.complete('cs_1')).toEqual({ ok: false, reason: 'not_ready', sessionId: 'cs_1' });
  });

  it('rechaza aprobar una sesión que no necesitaba aprobación', async () => {
    const base = await manualDefinition();
    const { core } = coreAt({ ...base, checkout: { approval_mode: 'auto', idempotency: { header: 'Idempotency-Key' } } });
    core.create(['CAFE-A'], 'EUR');

    expect(core.approve('cs_1')).toEqual({ ok: false, reason: 'not_pending', sessionId: 'cs_1' });
  });

  it('rechaza aprobar una sesión inexistente', async () => {
    const { core } = coreAt(await manualDefinition());

    expect(core.approve('cs_99')).toEqual({ ok: false, reason: 'not_found', sessionId: 'cs_99' });
  });

  it('rechaza aprobar una sesión caducada, aunque antes necesitara aprobación', async () => {
    const { core, advance } = coreAt(await manualDefinition());
    core.create(['CAFE-A'], 'EUR');
    advance(SESSION_TTL_MS);

    expect(core.approve('cs_1')).toEqual({ ok: false, reason: 'expired', sessionId: 'cs_1' });
  });

  it('rechaza aprobar una sesión ya completada', async () => {
    const { core } = coreAt(await manualDefinition());
    core.create(['CAFE-A'], 'EUR');
    core.approve('cs_1');
    core.complete('cs_1');

    expect(core.approve('cs_1')).toEqual({ ok: false, reason: 'already_completed', sessionId: 'cs_1' });
  });
});
