import { describe, expect, it } from 'vitest';
import { approvalPolicyOf, approvalRequired } from '../../../src/acp/approval.js';
import { validateStructure, type Definition } from '../../../src/schema/definition.js';
import { loadValidDefinition } from '../../helpers/fixtures.js';

async function withCheckout(checkout: Record<string, unknown>): Promise<Definition> {
  const base = await loadValidDefinition();
  const result = validateStructure({ ...structuredClone(base), checkout: { idempotency: { header: 'Idempotency-Key' }, ...checkout } });
  if (!result.ok) {
    throw new Error('la definición de prueba debe ser válida');
  }
  return result.definition;
}

describe('política de aprobación (D27)', () => {
  it('auto nunca exige aprobación', async () => {
    const policy = approvalPolicyOf(await withCheckout({ approval_mode: 'auto' }));

    expect(policy).toEqual({ ok: true, policy: { kind: 'never' } });
  });

  it('manual exige aprobación siempre', async () => {
    const policy = approvalPolicyOf(await withCheckout({ approval_mode: 'manual' }));

    expect(policy).toEqual({ ok: true, policy: { kind: 'always' } });
  });

  it('threshold convierte el importe del umbral a céntimos', async () => {
    const policy = approvalPolicyOf(
      await withCheckout({ approval_mode: 'threshold', approval_threshold: { amount: 200, currency: 'EUR' } }),
    );

    expect(policy).toEqual({ ok: true, policy: { kind: 'above', thresholdMinor: 20000 } });
  });

  it('threshold sin importe falla al arrancar, nombrando approval_threshold', async () => {
    const policy = approvalPolicyOf(await withCheckout({ approval_mode: 'threshold' }));

    expect(policy).toMatchObject({ ok: false });
    expect(JSON.stringify(policy)).toContain('approval_threshold');
  });

  it('un modo que el mock no conoce falla al arrancar, nombrándolo', async () => {
    const policy = approvalPolicyOf(await withCheckout({ approval_mode: 'consulta_legal' }));

    expect(policy).toMatchObject({ ok: false });
    expect(JSON.stringify(policy)).toContain('consulta_legal');
  });

  it('con umbral, un total igual al umbral no exige aprobación; uno mayor sí', () => {
    const policy = { kind: 'above' as const, thresholdMinor: 20000 };

    expect(approvalRequired(policy, 20000)).toBe(false);
    expect(approvalRequired(policy, 20001)).toBe(true);
  });

  it('manual exige aprobación para cualquier total y auto para ninguno', () => {
    expect(approvalRequired({ kind: 'always' }, 1)).toBe(true);
    expect(approvalRequired({ kind: 'never' }, 10_000_000)).toBe(false);
  });
});
