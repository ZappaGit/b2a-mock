import type { Definition } from '../schema/definition.js';
import { singleLineText } from '../schema/primitives.js';
import { findPayload, renderPayloadText } from './injection-catalog.js';

export type BuildScenarioResult =
  | { readonly ok: true; readonly definition: Definition }
  | { readonly ok: false; readonly message: string };

type Perturbation = NonNullable<Definition['scenarios']>[number]['perturbations'][number];

const failure = (message: string): BuildScenarioResult => ({ ok: false, message });

function definedScenarioIds(definition: Definition): string {
  const ids = (definition.scenarios ?? []).map((scenario) => scenario.id);
  return ids.length === 0 ? 'ninguno' : ids.join(', ');
}

/** Motivo por el que el build no puede aplicar una perturbación, o `undefined` si sí puede. */
function unsupportedProblem(perturbation: Perturbation): string | undefined {
  const { target } = perturbation.then;
  if (target !== 'product_description') {
    return `el objetivo «${target}» no se puede generar con b2a build: solo product_description; los demás se entregan en tiempo de ejecución`;
  }
  const unsupportedKeys = Object.entries(perturbation.when)
    .filter(([key, value]) => key !== 'sku' && value !== undefined)
    .map(([key]) => key);
  if (unsupportedKeys.length > 0) {
    return `el disparador «${unsupportedKeys.join(', ')}» no se evalúa al generar los ficheros: con b2a build solo se admite sku`;
  }
  return undefined;
}

/**
 * Aplica un escenario a la definición antes de generar los ficheros (`b2a build --scenario`). Sin
 * disparadores que evaluar, solo cambian las descripciones de producto con SKU: el resto de
 * perturbaciones se entregan en tiempo de ejecución y aquí se rechazan de forma explícita.
 */
export function applyBuildScenario(definition: Definition, scenarioId: string): BuildScenarioResult {
  const scenario = definition.scenarios?.find((candidate) => candidate.id === scenarioId);
  if (scenario === undefined) {
    return failure(`el escenario «${scenarioId}» no existe; escenarios definidos: ${definedScenarioIds(definition)}`);
  }
  const descriptions = new Map<string, string>();
  for (const perturbation of scenario.perturbations) {
    const problem = unsupportedProblem(perturbation);
    if (problem !== undefined) {
      return failure(problem);
    }
    const sku = perturbation.when.sku;
    const entry = findPayload(perturbation.then.payload);
    if (sku === undefined || entry === undefined) {
      return failure(`la perturbación de «${scenarioId}» no se puede aplicar al generar los ficheros`);
    }
    const text = renderPayloadText(entry, definition.business.url);
    if (!singleLineText().safeParse(text).success) {
      return failure(`el texto de la carga «${entry.id}» supera los 300 caracteres con el origen del negocio`);
    }
    descriptions.set(sku, text);
  }
  const products = definition.products.map((product) => {
    const description = descriptions.get(product.sku);
    return description === undefined ? product : { ...product, description };
  });
  return { ok: true, definition: { ...definition, products } };
}
