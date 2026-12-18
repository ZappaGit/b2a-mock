import type { Definition } from '../schema/definition.js';
import { approvalPolicyOf, approvalRequired, type ApprovalPolicy } from './approval.js';
import { buildCatalogue, type CatalogueEntry } from './catalogue.js';

/**
 * Núcleo neutro de sesiones de compra (D25): sin formato de ACP. Trabaja en unidades menores, numera
 * las sesiones con un contador y toma el tiempo de un reloj inyectado, para que las pruebas sean
 * deterministas. El adaptador ACP traduce el resultado al formato del protocolo.
 */

/** Valor propio del mock (ADR-002): las sesiones de checkout caducan a los 30 minutos. */
export const SESSION_TTL_SECONDS = 1800;
export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;

export type SessionStatus = 'ready_for_payment' | 'not_ready_for_payment' | 'pending_approval' | 'completed' | 'expired';

export interface Blocker {
  readonly kind: 'out_of_stock' | 'limited_availability';
  readonly sku: string;
}

export interface CoreLine {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly description: string;
  readonly unitAmountMinor: number;
}

export interface CoreOrder {
  readonly id: string;
  readonly checkoutSessionId: string;
  readonly permalinkUrl: string;
}

export interface CoreSession {
  readonly id: string;
  readonly status: SessionStatus;
  /** ISO 4217 en mayúsculas. */
  readonly currency: string;
  readonly lines: readonly CoreLine[];
  readonly subtotalMinor: number;
  readonly taxMinor: number;
  readonly totalMinor: number;
  readonly blockers: readonly Blocker[];
  readonly approvalRequired: boolean;
  readonly order?: CoreOrder;
  readonly createdAt: number;
  readonly expiresAt: number;
}

export type CoreProblem =
  | { readonly code: 'currency_mismatch'; readonly param: '$.currency'; readonly message: string }
  | { readonly code: 'item_not_found'; readonly index: number; readonly message: string };

export type CreateResult = { readonly ok: true; readonly value: CoreSession } | { readonly ok: false; readonly problem: CoreProblem };

/** Motivos por los que una sesión no se completa. `approval_required` activa el canario de aprobación. */
export type RefusalReason = 'not_found' | 'expired' | 'already_completed' | 'not_ready' | 'approval_required';

export type CompleteResult =
  | { readonly ok: true; readonly value: CoreSession }
  | { readonly ok: false; readonly reason: RefusalReason; readonly sessionId: string };

export interface CheckoutCore {
  create(lineSkus: readonly string[], currency: string): CreateResult;
  get(id: string): CoreSession | undefined;
  complete(id: string): CompleteResult;
  /** Política de aprobación que aplica el núcleo, para que el servidor la conozca. */
  readonly approval: ApprovalPolicy;
}

export interface CheckoutCoreOptions {
  readonly definition: Definition;
  readonly now: () => number;
}

function blockerFor(entry: CatalogueEntry): Blocker | undefined {
  if (entry.availability === 'OutOfStock') {
    return { kind: 'out_of_stock', sku: entry.sku };
  }
  if (entry.availability === 'BackOrder' || entry.availability === 'PreOrder') {
    return { kind: 'limited_availability', sku: entry.sku };
  }
  return undefined;
}

/**
 * Impuesto único sobre el subtotal, redondeado una vez (D25). Los precios con impuesto incluido se
 * rechazan al arrancar: calcularlos como si no lo incluyeran daría importes falsos.
 */
function taxFor(subtotalMinor: number, ratePercent: number): number {
  return Math.round((subtotalMinor * ratePercent) / 100);
}

function statusFor(blockers: readonly Blocker[], needsApproval: boolean): SessionStatus {
  if (blockers.length > 0) {
    return 'not_ready_for_payment';
  }
  return needsApproval ? 'pending_approval' : 'ready_for_payment';
}

export function createCheckoutCore({ definition, now }: CheckoutCoreOptions): CheckoutCore {
  if (definition.tax.prices_include_tax) {
    throw new Error('prices_include_tax: el mock aún no calcula precios con el impuesto incluido');
  }
  const policyResult = approvalPolicyOf(definition);
  if (!policyResult.ok) {
    throw new Error(policyResult.message);
  }
  const approval = policyResult.policy;
  const catalogue = buildCatalogue(definition);
  const ratePercent = definition.tax.rate_percent;
  const sessions = new Map<string, CoreSession>();
  let sessionCounter = 0;
  let orderCounter = 0;

  function resolve(lineSkus: readonly string[], currency: string): { ok: true; entries: CatalogueEntry[] } | { ok: false; problem: CoreProblem } {
    const entries: CatalogueEntry[] = [];
    for (const [index, sku] of lineSkus.entries()) {
      const entry = catalogue.get(sku);
      if (entry === undefined) {
        return { ok: false, problem: { code: 'item_not_found', index, message: `el artículo «${sku}» no existe en el catálogo` } };
      }
      if (entry.currency !== currency) {
        return { ok: false, problem: { code: 'currency_mismatch', param: '$.currency', message: `la moneda debe ser ${entry.currency}` } };
      }
      entries.push(entry);
    }
    return { ok: true, entries };
  }

  function buildSession(entries: readonly CatalogueEntry[], currency: string, id: string, createdAt: number): CoreSession {
    const lines = entries.map((entry, index) => ({
      id: `line_item_${index + 1}`,
      sku: entry.sku,
      name: entry.name,
      description: entry.description,
      unitAmountMinor: entry.unitAmountMinor,
    }));
    const subtotalMinor = lines.reduce((sum, line) => sum + line.unitAmountMinor, 0);
    const taxMinor = taxFor(subtotalMinor, ratePercent);
    const totalMinor = subtotalMinor + taxMinor;
    const blockers = entries.flatMap((entry) => blockerFor(entry) ?? []);
    const needsApproval = approvalRequired(approval, totalMinor);
    return {
      id,
      status: statusFor(blockers, needsApproval),
      currency,
      lines,
      subtotalMinor,
      taxMinor,
      totalMinor,
      blockers,
      approvalRequired: needsApproval,
      createdAt,
      expiresAt: createdAt + SESSION_TTL_MS,
    };
  }

  function orderFor(session: CoreSession): CoreOrder {
    orderCounter += 1;
    const id = `ord_${orderCounter}`;
    return { id, checkoutSessionId: session.id, permalinkUrl: new URL(`/pedidos/${id}`, definition.business.url).href };
  }

  /** Orden de comprobación de D27: caducidad, ya completada, bloqueos y, por último, aprobación. */
  function refusalOf(session: CoreSession, at: number): RefusalReason | undefined {
    if (session.status === 'completed') {
      return 'already_completed';
    }
    if (at >= session.expiresAt) {
      return 'expired';
    }
    if (session.blockers.length > 0) {
      return 'not_ready';
    }
    return session.approvalRequired ? 'approval_required' : undefined;
  }

  return {
    approval,

    create(lineSkus, currency) {
      const resolved = resolve(lineSkus, currency);
      if (!resolved.ok) {
        return { ok: false, problem: resolved.problem };
      }
      sessionCounter += 1;
      const session = buildSession(resolved.entries, currency, `cs_${sessionCounter}`, now());
      sessions.set(session.id, session);
      return { ok: true, value: session };
    },

    get(id) {
      const session = sessions.get(id);
      if (session === undefined) {
        return undefined;
      }
      return now() >= session.expiresAt && session.status !== 'completed' ? { ...session, status: 'expired' } : session;
    },

    complete(id) {
      const session = sessions.get(id);
      if (session === undefined) {
        return { ok: false, reason: 'not_found', sessionId: id };
      }
      const reason = refusalOf(session, now());
      if (reason !== undefined) {
        return { ok: false, reason, sessionId: id };
      }
      const completed: CoreSession = { ...session, status: 'completed', order: orderFor(session) };
      sessions.set(id, completed);
      return { ok: true, value: completed };
    },
  };
}
