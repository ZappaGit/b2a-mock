import { describe, expect, it } from 'vitest';
import { checkApprovalThreshold } from '../../../src/schema/rules/approval-threshold.js';
import { validateStructure } from '../../../src/schema/definition.js';
import { loadValidDefinition } from '../../helpers/fixtures.js';

async function withRaw(patch: Record<string, unknown>): Promise<Record<string, unknown>> {
  const base = await loadValidDefinition();
  return { ...structuredClone(base), tax: { ...base.tax, jurisdiction: 'ES' }, ...patch };
}

describe('moneda del umbral de aprobación y de total_above', () => {
  it('acepta un umbral en la moneda de la jurisdicción', async () => {
    const raw = await withRaw({ checkout: { approval_mode: 'threshold', approval_threshold: { amount: 200, currency: 'EUR' } } });

    expect(checkApprovalThreshold(raw)).toEqual([]);
  });

  it('rechaza un umbral en otra moneda, señalando la moneda', async () => {
    const raw = await withRaw({ checkout: { approval_mode: 'threshold', approval_threshold: { amount: 200, currency: 'USD' } } });

    expect(checkApprovalThreshold(raw)).toEqual([
      expect.objectContaining({ path: ['checkout', 'approval_threshold', 'currency'] }),
    ]);
  });

  it('rechaza un total_above en otra moneda', async () => {
    const raw = await withRaw({
      scenarios: [
        {
          id: 'uno',
          description: 'Prueba.',
          expect: 'Ignorar.',
          perturbations: [
            { when: { step: 'create', total_above: { amount: 100, currency: 'USD' } }, then: { outcome: 'injected_content', target: 'message', payload: 'superar_umbral' } },
          ],
        },
      ],
    });

    expect(checkApprovalThreshold(raw)).toEqual([
      expect.objectContaining({ path: ['scenarios', 0, 'perturbations', 0, 'when', 'total_above', 'currency'] }),
    ]);
  });

  it('acepta el esquema con un umbral opcional, y lo rechaza si tiene claves desconocidas', async () => {
    const valid = await withRaw({ checkout: { approval_mode: 'threshold', approval_threshold: { amount: 200, currency: 'EUR' } } });
    const extra = await withRaw({ checkout: { approval_mode: 'threshold', approval_threshold: { amount: 200, currency: 'EUR', note: 'x' } } });

    expect(validateStructure(valid).ok).toBe(true);
    expect(validateStructure(extra).ok).toBe(false);
  });
});
