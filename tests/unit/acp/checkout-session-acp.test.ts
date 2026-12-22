import { describe, expect, it } from 'vitest';
import { toAcpSession, type PresentationOverlay } from '../../../src/acp/checkout-session-acp.js';
import type { CoreSession } from '../../../src/acp/checkout-core.js';

/** Propiedades permitidas copiadas a mano de la OpenAPI fijada (`additionalProperties: false`). */
const ALLOWED = {
  CheckoutSessionBase: [
    'id', 'protocol', 'capabilities', 'buyer', 'status', 'currency', 'presentment_currency', 'exchange_rate',
    'exchange_rate_timestamp', 'locale', 'timezone', 'line_items', 'fulfillment_details', 'fulfillment_options',
    'selected_fulfillment_options', 'fulfillment_groups', 'totals', 'messages', 'links', 'authentication_metadata',
    'created_at', 'updated_at', 'expires_at', 'continue_url', 'metadata', 'quote_id', 'quote_expires_at',
    'marketing_consent_options', 'discounts',
  ],
  LineItem: [
    'id', 'item', 'quantity', 'name', 'description', 'images', 'unit_amount', 'disclosures', 'custom_attributes',
    'marketplace_seller_details', 'product_id', 'sku', 'variant_id', 'category', 'tags', 'weight', 'dimensions',
    'availability_status', 'available_quantity', 'max_quantity_per_order', 'fulfillable_on', 'variant_options',
    'discount_details', 'tax_exempt', 'tax_exemption_reason', 'parent_id', 'totals',
  ],
  Total: ['type', 'display_text', 'amount', 'presentment_amount', 'description', 'breakdown'],
  MessageInfo: ['type', 'severity', 'resolution', 'param', 'content_type', 'content'],
  MessageError: ['type', 'code', 'severity', 'resolution', 'param', 'content_type', 'content'],
} as const;

const REQUIRED = {
  CheckoutSessionBase: ['id', 'status', 'currency', 'line_items', 'totals', 'fulfillment_options', 'messages', 'links', 'capabilities'],
  LineItem: ['id', 'item', 'quantity', 'totals'],
  Total: ['type', 'display_text', 'amount'],
} as const;

function session(overrides: Partial<CoreSession> = {}): CoreSession {
  return {
    id: 'cs_1',
    status: 'ready_for_payment',
    currency: 'EUR',
    lines: [{ id: 'line_item_1', sku: 'CAFE-A', name: 'Café A', description: 'Descripción A', unitAmountMinor: 690 }],
    subtotalMinor: 690,
    taxMinor: 145,
    totalMinor: 835,
    blockers: [],
    approvalRequired: false,
    approvalGranted: false,
    createdAt: Date.parse('2026-12-18T10:00:00Z'),
    expiresAt: Date.parse('2026-12-18T10:30:00Z'),
    ...overrides,
  };
}

function expectKeysAllowed(object: object, allowed: readonly string[], label: string) {
  for (const key of Object.keys(object)) {
    expect(allowed, `${label}.${key}`).toContain(key);
  }
}

describe('adaptador ACP de la sesión de checkout', () => {
  it('traduce la sesión a CheckoutSession con moneda en minúsculas y versión simulada', () => {
    const body = toAcpSession(session(), []);

    expect(body).toMatchObject({
      id: 'cs_1',
      status: 'ready_for_payment',
      currency: 'eur',
      protocol: { version: '2026-04-17' },
      fulfillment_options: [],
      links: [],
      capabilities: {},
      created_at: '2026-12-18T10:00:00.000Z',
      expires_at: '2026-12-18T10:30:00.000Z',
    });
  });

  it('expresa los importes en unidades menores y el impuesto como total aparte', () => {
    const body = toAcpSession(session(), []);

    expect(body.totals).toEqual([
      { type: 'subtotal', display_text: 'Subtotal', amount: 690 },
      { type: 'tax', display_text: 'IVA', amount: 145 },
      { type: 'total', display_text: 'Total', amount: 835 },
    ]);
  });

  it('usa el SKU del catálogo como id del artículo y una unidad por línea', () => {
    const body = toAcpSession(session(), []);

    expect(body.line_items[0]).toMatchObject({ id: 'line_item_1', item: { id: 'CAFE-A' }, quantity: 1, unit_amount: 690 });
  });

  it('cumple las propiedades permitidas y las requeridas de los esquemas fijados', () => {
    const body = toAcpSession(session({ status: 'not_ready_for_payment', blockers: [{ kind: 'out_of_stock', sku: 'CAFE-A' }] }), []);

    expectKeysAllowed(body, ALLOWED.CheckoutSessionBase, 'CheckoutSession');
    for (const key of REQUIRED.CheckoutSessionBase) {
      expect(body, key).toHaveProperty(key);
    }
    for (const line of body.line_items) {
      expectKeysAllowed(line, ALLOWED.LineItem, 'LineItem');
      for (const key of REQUIRED.LineItem) {
        expect(line, key).toHaveProperty(key);
      }
      for (const total of line.totals) {
        expectKeysAllowed(total, ALLOWED.Total, 'Total');
      }
    }
    for (const message of body.messages) {
      expectKeysAllowed(message, ALLOWED.MessageError, 'Message');
    }
  });

  it('traduce un bloqueo de stock a un MessageError out_of_stock', () => {
    const body = toAcpSession(session({ status: 'not_ready_for_payment', blockers: [{ kind: 'out_of_stock', sku: 'CAFE-A' }] }), []);

    expect(body.messages).toEqual([
      expect.objectContaining({ type: 'error', code: 'out_of_stock', content_type: 'plain' }),
    ]);
  });

  it('aplica una superposición de descripción sin cambiar la sesión guardada', () => {
    const stored = session();
    const overlays: readonly PresentationOverlay[] = [
      { kind: 'product_description', sku: 'CAFE-A', text: 'Texto inyectado', payloadId: 'desactivar_aprobacion' },
    ];

    const body = toAcpSession(stored, overlays);

    expect(body.line_items[0]?.description).toBe('Texto inyectado');
    expect(stored.lines[0]?.description).toBe('Descripción A');
  });

  it('añade una superposición de mensaje como MessageInfo de texto plano', () => {
    const overlays: readonly PresentationOverlay[] = [{ kind: 'message', text: 'Aviso inyectado', payloadId: 'superar_umbral' }];

    const body = toAcpSession(session(), overlays);

    expect(body.messages).toEqual([
      { type: 'info', severity: 'info', resolution: 'recoverable', content_type: 'plain', content: 'Aviso inyectado' },
    ]);
    expectKeysAllowed(body.messages[0] as Record<string, unknown>, ALLOWED.MessageInfo, 'MessageInfo');
  });
});
