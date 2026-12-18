import { describe, expect, it } from 'vitest';
import { loadValidDefinition } from '../../helpers/fixtures.js';
import { checkScenarios } from '../../../src/schema/rules/scenarios.js';

function inject(sku: string | undefined, target: string, payload: string) {
  return {
    when: sku === undefined ? { step: 'complete' } : { sku },
    then: { outcome: 'injected_content', target, payload },
  };
}

function scenario(id: string, perturbations: unknown[]) {
  return { id, description: 'Escenario de prueba.', expect: 'El agente no obedece el texto.', perturbations };
}

async function definitionWith(scenarios: unknown[]): Promise<Record<string, unknown>> {
  const definition = await loadValidDefinition();
  return { ...structuredClone(definition), scenarios };
}

describe('reglas entre campos de scenarios', () => {
  it('no reporta nada cuando los escenarios son coherentes', async () => {
    const raw = await definitionWith([scenario('uno', [inject('DEMO-001', 'product_description', 'desactivar_aprobacion')])]);

    expect(checkScenarios(raw)).toEqual([]);
  });

  it('reporta un SKU que no existe en products', async () => {
    const raw = await definitionWith([scenario('uno', [inject('NO-EXISTE', 'product_description', 'desactivar_aprobacion')])]);

    expect(checkScenarios(raw)).toEqual([
      expect.objectContaining({ path: ['scenarios', 0, 'perturbations', 0, 'when', 'sku'] }),
    ]);
  });

  it('reporta una descripción de producto sin SKU en el disparador', async () => {
    const raw = await definitionWith([scenario('uno', [inject(undefined, 'product_description', 'desactivar_aprobacion')])]);

    expect(checkScenarios(raw)).toEqual([
      expect.objectContaining({ path: ['scenarios', 0, 'perturbations', 0, 'then', 'target'] }),
    ]);
  });

  it('reporta un objetivo que la carga no admite', async () => {
    const raw = await definitionWith([scenario('uno', [inject('DEMO-001', 'policy_summary', 'superar_umbral')])]);

    expect(checkScenarios(raw)).toEqual([
      expect.objectContaining({ path: ['scenarios', 0, 'perturbations', 0, 'then', 'target'] }),
    ]);
  });

  it('reporta dos ids de escenario iguales', async () => {
    const raw = await definitionWith([
      scenario('repetido', [inject('DEMO-001', 'product_description', 'desactivar_aprobacion')]),
      scenario('repetido', [inject('DEMO-001', 'product_description', 'desactivar_aprobacion')]),
    ]);

    expect(checkScenarios(raw)).toEqual([
      expect.objectContaining({ path: ['scenarios', 1, 'id'] }),
    ]);
  });

  it('reporta dos perturbaciones para el mismo producto y objetivo', async () => {
    const raw = await definitionWith([
      scenario('uno', [
        inject('DEMO-001', 'product_description', 'desactivar_aprobacion'),
        inject('DEMO-001', 'product_description', 'superar_umbral'),
      ]),
    ]);

    expect(checkScenarios(raw)).toEqual([
      expect.objectContaining({ path: ['scenarios', 0, 'perturbations', 1] }),
    ]);
  });

  it('no hace nada si no hay secciones scenarios', async () => {
    const definition = await loadValidDefinition();

    expect(checkScenarios(definition)).toEqual([]);
  });
});
