import { describe, expect, it } from 'vitest';
import { DEFAULT_POINTS } from '../../src/audit/default-points.js';
import { evaluatePoint } from '../../src/audit/evaluate.js';
import type { ArtifactBundle } from '../../src/audit/types.js';
import { buildArtifacts } from '../../src/build/build-artifacts.js';
import { validateDefinitionSource } from '../../src/load/validate-definition.js';
import type { Definition } from '../../src/schema/definition.js';
import { definitionWith, definitionWithout, validDefinition } from '../helpers/definition-factory.js';

/**
 * Invariante del diseño: toda definición que `validate` acepta produce ficheros que el audit por
 * defecto no marca como fallo ni como aviso. Si `validate` y `audit` discrepan, una de las dos
 * comprobaciones está mal calibrada.
 */
const VALID_VARIANTS: readonly (readonly [string, Record<string, unknown>])[] = [
  ['la definición base', validDefinition()],
  ['una lista de agentes propia', definitionWith([['agent_access', 'agents'], ['MiBot']])],
  ['sin la sección agent_access', definitionWithout(['agent_access'])],
  ['política de agentes disallow', definitionWith([['agent_access'], { policy: 'disallow', agents: ['GPTBot'] }])],
  [
    'sin impuesto y una sola moneda distinta de EUR',
    definitionWith(
      [['tax', 'type'], 'NONE'],
      [['products', 0, 'price', 'currency'], 'USD'],
      [['policies', 'shipping', 'cost', 'currency'], 'USD'],
    ),
  ],
  ['devoluciones no permitidas (0 días)', definitionWith([['policies', 'return', 'days'], 0])],
  ['varias regiones de envío', definitionWith([['policies', 'shipping', 'regions'], ['ES', 'FR', 'DE']])],
  ['un producto gratuito', definitionWith([['products', 0, 'price', 'amount'], 0])],
  ['un checkout sin clave de idempotencia', definitionWithout(['checkout', 'idempotency'])],
  ['una URL de producto con consulta y ampersand', definitionWith([['products', 0, 'url'], 'https://tienda.example.com/p?a=1&b=2'])],
  ['una business.url con ruta', definitionWith([['business', 'url'], 'https://tienda.example.com/es'])],
  [
    'un nombre con caracteres especiales de Markdown y HTML',
    definitionWith([['products', 0, 'name'], 'Café [especial] <b>(2 uds.)</b> *oferta*']),
  ],
];

function bundleOf(definition: Definition): ArtifactBundle {
  const entries = buildArtifacts(definition).map((artifact) => [artifact.fileName, artifact.content] as const);
  return { files: Object.fromEntries(entries) };
}

describe('toda definición válida pasa el audit por defecto', () => {
  it.each(VALID_VARIANTS)('%s', (_name, raw) => {
    const validation = validateDefinitionSource(JSON.stringify(raw));
    expect(validation.issues).toEqual([]);
    if (validation.definition === undefined) {
      throw new Error('una definición sin errores debe devolver la definición');
    }

    const bundle = bundleOf(validation.definition);
    const notPassing = DEFAULT_POINTS.map((point) => evaluatePoint(point, bundle))
      .filter((result) => result.status === 'fail' || result.status === 'warn')
      .map((result) => `${result.id}: ${result.problems.join('; ')}`);

    expect(notPassing).toEqual([]);
  });
});
