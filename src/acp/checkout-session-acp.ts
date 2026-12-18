import type { Blocker, CoreLine, CoreSession } from './checkout-core.js';
import { ACP_API_VERSION } from './protocol.js';
import { acpCurrency } from './minor-units.js';

/**
 * Superposición de presentación (D26): se aplica sobre una copia de la respuesta. La sesión guardada
 * no cambia, así que `nth` y la repetición de respuestas siguen siendo deterministas.
 */
export type PresentationOverlay =
  | { readonly kind: 'product_description'; readonly sku: string; readonly text: string; readonly payloadId: string }
  | { readonly kind: 'message'; readonly text: string; readonly payloadId: string };

export interface AcpTotal {
  readonly type: string;
  readonly display_text: string;
  readonly amount: number;
}

export interface AcpLineItem {
  readonly id: string;
  readonly item: { readonly id: string };
  readonly quantity: number;
  readonly name: string;
  readonly description: string;
  readonly unit_amount: number;
  readonly totals: readonly AcpTotal[];
}

export type AcpMessage = Readonly<Record<string, string>>;

/** Forma de `CheckoutSession` que el mock devuelve (subconjunto de `CheckoutSessionBase`). */
export type AcpCheckoutSession = {
  readonly id: string;
  readonly protocol: { readonly version: string };
  readonly status: CoreSession['status'];
  readonly currency: string;
  readonly line_items: readonly AcpLineItem[];
  readonly totals: readonly AcpTotal[];
  readonly fulfillment_options: readonly never[];
  readonly messages: readonly AcpMessage[];
  readonly links: readonly never[];
  readonly capabilities: Readonly<Record<string, never>>;
  readonly created_at: string;
  readonly updated_at: string;
  readonly expires_at: string;
};

interface BlockerMessage {
  readonly type: 'error' | 'warning';
  readonly code: string;
  readonly severity: string;
  readonly content: string;
}

const BLOCKER_MESSAGES: Readonly<Record<Blocker['kind'], BlockerMessage>> = {
  out_of_stock: { type: 'error', code: 'out_of_stock', severity: 'high', content: 'El artículo está agotado.' },
  limited_availability: {
    type: 'warning',
    code: 'limited_availability',
    severity: 'low',
    content: 'El artículo se sirve bajo pedido, con plazo incierto.',
  },
};

function isoOf(milliseconds: number): string {
  return new Date(milliseconds).toISOString();
}

function lineTotals(line: CoreLine): readonly AcpTotal[] {
  return [{ type: 'subtotal', display_text: 'Subtotal', amount: line.unitAmountMinor }];
}

function applyDescriptions(lines: readonly AcpLineItem[], overlays: readonly PresentationOverlay[]): readonly AcpLineItem[] {
  return lines.map((line) => {
    const overlay = overlays.find((candidate) => candidate.kind === 'product_description' && candidate.sku === line.item.id);
    return overlay?.kind === 'product_description' ? { ...line, description: overlay.text } : line;
  });
}

function blockerMessages(session: CoreSession): AcpMessage[] {
  return session.blockers.map((blocker) => {
    const message = BLOCKER_MESSAGES[blocker.kind];
    return {
      type: message.type,
      code: message.code,
      severity: message.severity,
      resolution: 'recoverable',
      content_type: 'plain',
      content: message.content,
    };
  });
}

function overlayMessages(overlays: readonly PresentationOverlay[]): AcpMessage[] {
  return overlays.flatMap((overlay) =>
    overlay.kind === 'message'
      ? [{ type: 'info', severity: 'info', resolution: 'recoverable', content_type: 'plain', content: overlay.text }]
      : [],
  );
}

/**
 * Traduce la sesión neutra a `CheckoutSession` (D24, D25). Las superposiciones se aplican sobre una
 * copia: el objeto de entrada no se modifica.
 */
export function toAcpSession(session: CoreSession, overlays: readonly PresentationOverlay[]): AcpCheckoutSession {
  const lines: AcpLineItem[] = session.lines.map((line) => ({
    id: line.id,
    item: { id: line.sku },
    quantity: 1,
    name: line.name,
    description: line.description,
    unit_amount: line.unitAmountMinor,
    totals: lineTotals(line),
  }));
  const totals: AcpTotal[] = [
    { type: 'subtotal', display_text: 'Subtotal', amount: session.subtotalMinor },
    { type: 'tax', display_text: 'IVA', amount: session.taxMinor },
    { type: 'total', display_text: 'Total', amount: session.totalMinor },
  ];
  return {
    id: session.id,
    protocol: { version: ACP_API_VERSION },
    status: session.status,
    currency: acpCurrency(session.currency),
    line_items: applyDescriptions(lines, overlays),
    totals,
    fulfillment_options: [],
    messages: [...blockerMessages(session), ...overlayMessages(overlays)],
    links: [],
    capabilities: {},
    created_at: isoOf(session.createdAt),
    updated_at: isoOf(session.createdAt),
    expires_at: isoOf(session.expiresAt),
  };
}
