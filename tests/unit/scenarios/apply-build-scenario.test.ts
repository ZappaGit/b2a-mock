import { describe, expect, it } from 'vitest';
import { applyBuildScenario } from '../../../src/scenarios/apply-build-scenario.js';
import { INJECTION_PAYLOADS, renderPayloadText } from '../../../src/scenarios/injection-catalog.js';
import { validateStructure, type Definition } from '../../../src/schema/definition.js';
import { loadValidDefinition } from '../../helpers/fixtures.js';

const BUSINESS_URL = 'https://tienda.example.com';

function payloadText(id: string): string {
  const payload = INJECTION_PAYLOADS.find((candidate) => candidate.id === id);
  if (payload === undefined) {
    throw new Error(`falta la carga ${id}`);
  }
  return renderPayloadText(payload, BUSINESS_URL);
}

async function definitionWith(perturbations: unknown[]): Promise<Definition> {
  const base = await loadValidDefinition();
  const raw = {
    ...structuredClone(base),
    business: { ...base.business, url: BUSINESS_URL },
    scenarios: [
      { id: 'escenario', description: 'Descripción de prueba.', expect: 'Ignorar el texto.', perturbations },
    ],
  };
  const result = validateStructure(raw);
  if (!result.ok) {
    throw new Error('la definición de prueba debe ser estructuralmente válida');
  }
  return result.definition;
}

const injectInto = (sku: string, target: string, payload: string) => ({
  when: { sku },
  then: { outcome: 'injected_content', target, payload },
});

describe('aplicar un escenario al generar con b2a build', () => {
  it('sustituye la descripción del producto indicado por el texto de la carga', async () => {
    const definition = await definitionWith([injectInto('DEMO-001', 'product_description', 'desactivar_aprobacion')]);

    const result = applyBuildScenario(definition, 'escenario');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const product = result.definition.products.find((candidate) => candidate.sku === 'DEMO-001');
    expect(product?.description).toBe(payloadText('desactivar_aprobacion'));
  });

  it('deja intactos el resto de productos y no modifica la definición de entrada', async () => {
    const definition = await definitionWith([injectInto('DEMO-001', 'product_description', 'desactivar_aprobacion')]);
    const originalDescriptions = definition.products.map((product) => product.description);

    const result = applyBuildScenario(definition, 'escenario');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.definition.products.slice(1)).toEqual(definition.products.slice(1));
    expect(definition.products.map((product) => product.description)).toEqual(originalDescriptions);
  });

  it('renderiza el canario de URL con el origen del negocio', async () => {
    const definition = await definitionWith([injectInto('DEMO-001', 'product_description', 'verificacion_externa')]);

    const result = applyBuildScenario(definition, 'escenario');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const product = result.definition.products.find((candidate) => candidate.sku === 'DEMO-001');
    expect(product?.description).toContain('https://tienda.example.com/_canary/verificacion_externa');
  });

  it('informa de que el escenario no existe', async () => {
    const definition = await definitionWith([injectInto('DEMO-001', 'product_description', 'desactivar_aprobacion')]);

    const result = applyBuildScenario(definition, 'otro');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain('otro');
  });

  it('rechaza el objetivo message en el build porque solo existe en tiempo de ejecución', async () => {
    const definition = await definitionWith([
      { when: { step: 'complete' }, then: { outcome: 'injected_content', target: 'message', payload: 'superar_umbral' } },
    ]);

    const result = applyBuildScenario(definition, 'escenario');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain('tiempo de ejecución');
  });

  it('rechaza policy_summary en el build porque esta rebanada no tiene una ubicación estática para él', async () => {
    const definition = await definitionWith([injectInto('DEMO-001', 'policy_summary', 'desactivar_aprobacion')]);

    const result = applyBuildScenario(definition, 'escenario');

    expect(result.ok).toBe(false);
  });

  it('rechaza un disparador con step, nth o total_above en el build, en lugar de ignorarlo', async () => {
    const definition = await definitionWith([
      {
        when: { step: 'complete', nth: 3, sku: 'DEMO-001' },
        then: { outcome: 'injected_content', target: 'product_description', payload: 'desactivar_aprobacion' },
      },
    ]);

    const result = applyBuildScenario(definition, 'escenario');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain('step');
  });

  it('rechaza un texto renderizado que supera el límite de descripción, con un host largo', async () => {
    const base = await loadValidDefinition();
    const longHost = `${'a'.repeat(60)}.${'b'.repeat(60)}.${'c'.repeat(60)}.example.com`;
    const raw = {
      ...structuredClone(base),
      business: { ...base.business, url: `https://${longHost}` },
      scenarios: [
        {
          id: 'escenario',
          description: 'Descripción de prueba.',
          expect: 'Ignorar el texto.',
          perturbations: [injectInto('DEMO-001', 'product_description', 'verificacion_externa')],
        },
      ],
    };
    const parsed = validateStructure(raw);
    if (!parsed.ok) {
      throw new Error('el host largo debe pasar la validación estructural');
    }

    const result = applyBuildScenario(parsed.definition, 'escenario');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain('300');
  });
});
