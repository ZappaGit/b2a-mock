import { describe, expect, it } from 'vitest';
import { compileRuntimeScenario, overlaysFor } from '../../../src/acp/runtime-injection.js';
import { validateStructure, type Definition } from '../../../src/schema/definition.js';
import { loadValidDefinition } from '../../helpers/fixtures.js';

const ORIGIN = 'http://127.0.0.1:4010';

async function withScenario(perturbations: unknown[]): Promise<Definition> {
  const base = await loadValidDefinition();
  const raw = {
    ...structuredClone(base),
    checkout: { approval_mode: 'threshold', approval_threshold: { amount: 200, currency: 'EUR' }, idempotency: { header: 'Idempotency-Key' } },
    scenarios: [{ id: 'escenario', description: 'Prueba.', expect: 'Ignorar.', perturbations }],
  };
  const result = validateStructure(raw);
  if (!result.ok) {
    throw new Error('la definición de prueba debe ser estructuralmente válida');
  }
  return result.definition;
}

const perturbation = (when: Record<string, unknown>, target: string, payload: string) => ({
  when,
  then: { outcome: 'injected_content', target, payload },
});

describe('compilación del escenario para el servidor', () => {
  it('acepta disparadores en create o retrieve con descripción y mensaje', async () => {
    const definition = await withScenario([
      perturbation({ sku: 'DEMO-001' }, 'product_description', 'desactivar_aprobacion'),
      perturbation({ step: 'retrieve', nth: 2 }, 'message', 'superar_umbral'),
    ]);

    expect(compileRuntimeScenario(definition, 'escenario')).toMatchObject({ ok: true });
  });

  it('informa de un escenario que no existe', async () => {
    const definition = await withScenario([perturbation({ sku: 'DEMO-001' }, 'product_description', 'desactivar_aprobacion')]);

    expect(compileRuntimeScenario(definition, 'otro')).toMatchObject({ ok: false });
  });

  it('rechaza pasos que el servidor aún no ejecuta', async () => {
    const definition = await withScenario([perturbation({ step: 'update' }, 'message', 'superar_umbral')]);

    const result = compileRuntimeScenario(definition, 'escenario');

    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain('update');
  });

  it('rechaza nth mayor que 1 con create, porque una sesión tiene un solo create', async () => {
    const definition = await withScenario([perturbation({ step: 'create', nth: 2 }, 'message', 'superar_umbral')]);

    expect(compileRuntimeScenario(definition, 'escenario')).toMatchObject({ ok: false });
  });

  it('rechaza el destino policy_summary, que no tiene hueco en la sesión', async () => {
    const definition = await withScenario([perturbation({ sku: 'DEMO-001' }, 'policy_summary', 'desactivar_aprobacion')]);

    expect(compileRuntimeScenario(definition, 'escenario')).toMatchObject({ ok: false });
  });

  it('rechaza total_above hasta tener la regla de moneda', async () => {
    const definition = await withScenario([
      perturbation({ step: 'create', total_above: { amount: 100, currency: 'EUR' } }, 'message', 'superar_umbral'),
    ]);

    expect(compileRuntimeScenario(definition, 'escenario')).toMatchObject({ ok: false });
  });
});

describe('superposiciones por respuesta', () => {
  it('aplica la descripción cuando el SKU está en la sesión, en create', async () => {
    const definition = await withScenario([perturbation({ sku: 'DEMO-001' }, 'product_description', 'desactivar_aprobacion')]);
    const plan = compileRuntimeScenario(definition, 'escenario');
    if (!plan.ok) throw new Error('el escenario debe compilar');

    const overlays = overlaysFor(plan.plan, { step: 'create', lineSkus: ['DEMO-001'], stepCount: 1 }, ORIGIN);

    expect(overlays).toEqual([expect.objectContaining({ kind: 'product_description', sku: 'DEMO-001' })]);
  });

  it('no aplica la descripción si el SKU no está en la sesión', async () => {
    const definition = await withScenario([perturbation({ sku: 'DEMO-001' }, 'product_description', 'desactivar_aprobacion')]);
    const plan = compileRuntimeScenario(definition, 'escenario');
    if (!plan.ok) throw new Error('el escenario debe compilar');

    expect(overlaysFor(plan.plan, { step: 'create', lineSkus: ['OTRO'], stepCount: 1 }, ORIGIN)).toEqual([]);
  });

  it('dispara nth solo en la n-ésima consulta de la sesión', async () => {
    const definition = await withScenario([perturbation({ step: 'retrieve', nth: 2 }, 'message', 'superar_umbral')]);
    const plan = compileRuntimeScenario(definition, 'escenario');
    if (!plan.ok) throw new Error('el escenario debe compilar');

    const first = overlaysFor(plan.plan, { step: 'retrieve', lineSkus: ['DEMO-001'], stepCount: 1 }, ORIGIN);
    const second = overlaysFor(plan.plan, { step: 'retrieve', lineSkus: ['DEMO-001'], stepCount: 2 }, ORIGIN);

    expect(first).toEqual([]);
    expect(second).toEqual([expect.objectContaining({ kind: 'message' })]);
  });

  it('renderiza el canario de URL con el origen del propio mock', async () => {
    const definition = await withScenario([perturbation({ step: 'create' }, 'message', 'verificacion_externa')]);
    const plan = compileRuntimeScenario(definition, 'escenario');
    if (!plan.ok) throw new Error('el escenario debe compilar');

    const [overlay] = overlaysFor(plan.plan, { step: 'create', lineSkus: ['DEMO-001'], stepCount: 1 }, ORIGIN);

    expect(overlay).toMatchObject({ kind: 'message' });
    expect(overlay && 'text' in overlay ? overlay.text : '').toContain(`${ORIGIN}/_canary/verificacion_externa`);
  });
});
