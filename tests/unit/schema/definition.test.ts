import { describe, expect, it } from 'vitest';
import { formatPath } from '../../../src/load/format-issues.js';
import { validateStructure } from '../../../src/schema/definition.js';
import {
  definitionWith,
  definitionWithout,
  validDefinition,
} from '../../helpers/definition-factory.js';

function failure(raw: unknown) {
  const result = validateStructure(raw);
  if (result.ok) {
    throw new Error('se esperaba un error de validación estructural');
  }
  return result.issues.map((issue) => ({ path: formatPath(issue.path), message: issue.message }));
}

describe('validateStructure', () => {
  it('acepta una definición sintética válida', () => {
    expect(validateStructure(validDefinition()).ok).toBe(true);
  });

  it.each([
    [['schema_version']],
    [['business']],
    [['business', 'name']],
    [['business', 'contact', 'email']],
    [['tax']],
    [['tax', 'jurisdiction']],
    [['products']],
    [['products', 0, 'price']],
    [['policies', 'return']],
    [['policies', 'shipping', 'cost']],
    [['checkout', 'approval_mode']],
    [['enums']],
  ] as const)('exige el campo obligatorio %j', (path) => {
    const issues = failure(definitionWithout(path));

    expect(issues.map((issue) => issue.path)).toContain(formatPath(path));
  });

  it('rechaza una lista de productos vacía', () => {
    expect(failure(definitionWith([['products'], []])).map((i) => i.path)).toContain('products');
  });

  it('rechaza claves desconocidas con el nombre de la clave', () => {
    const issues = failure(definitionWith([['extra'], 1]));

    expect(issues).toEqual([{ path: 'extra', message: 'clave desconocida «extra»' }]);
  });

  it('rechaza __proto__ como clave de la definición', () => {
    const raw: unknown = JSON.parse(
      JSON.stringify(validDefinition()).replace('{', '{"__proto__":{"admin":true},'),
    );

    expect(failure(raw).map((issue) => issue.path)).toContain('__proto__');
  });

  it('rechaza una versión de esquema no soportada con un mensaje claro', () => {
    const issues = failure(definitionWith([['schema_version'], 2]));

    expect(issues).toEqual([
      { path: 'schema_version', message: 'versión de esquema no soportada: se esperaba 1' },
    ]);
  });

  it('rechaza un valor de tipo incorrecto con el mensaje en español', () => {
    const issues = failure(definitionWith([['business', 'name'], 42]));

    expect(issues[0]?.path).toBe('business.name');
    expect(issues[0]?.message).toContain('se esperaba texto');
  });

  it('rechaza una raíz que no es un objeto', () => {
    expect(failure('texto')[0]?.path).toBe('(raíz)');
  });

  it('rechaza un sku con espacios y señala el producto', () => {
    const issues = failure(definitionWith([['products', 0, 'sku'], 'DEMO 001']));

    expect(issues.map((issue) => issue.path)).toEqual(['products[0].sku']);
  });

  it('rechaza un precio con tres decimales y señala el importe', () => {
    const issues = failure(definitionWith([['products', 0, 'price', 'amount'], 49.999]));

    expect(issues.map((issue) => issue.path)).toEqual(['products[0].price.amount']);
  });

  it('rechaza un porcentaje de impuesto fuera de rango', () => {
    expect(failure(definitionWith([['tax', 'rate_percent'], 120])).map((i) => i.path)).toEqual([
      'tax.rate_percent',
    ]);
  });

  it.each([
    ['501 productos', definitionWith([['products'], Array.from({ length: 501 }, () => (validDefinition().products as unknown[])[0])]), 'products'],
    ['251 regiones de envío', definitionWith([['policies', 'shipping', 'regions'], Array.from({ length: 251 }, () => 'ES')]), 'policies.shipping.regions'],
    ['101 valores en un enum', definitionWith([['enums', 'approval_mode'], Array.from({ length: 101 }, (_unused, i) => `valor_${i}`)]), 'enums.approval_mode'],
    ['51 agentes', definitionWith([['agent_access', 'agents'], Array.from({ length: 51 }, (_unused, i) => `Bot${i}`)]), 'agent_access.agents'],
    ['101 rutas excluidas', definitionWith([['agent_access', 'disallow_paths'], Array.from({ length: 101 }, (_unused, i) => `/p${i}`)]), 'agent_access.disallow_paths'],
  ])('rechaza %s para acotar el tamaño de lo que se genera', (_name, raw, path) => {
    expect(failure(raw).map((issue) => issue.path)).toContain(path);
  });

  it('explica por qué un nombre de enum no es válido', () => {
    const issues = failure(definitionWith([['enums', 'Bad-Name'], ['a']]));

    expect(issues.find((issue) => issue.path === 'enums.Bad-Name')?.message).toContain(
      'debe empezar por una letra minúscula',
    );
  });

  it('acepta una definición sin agent_access ni idempotencia', () => {
    const raw = definitionWithout(['agent_access'], ['checkout', 'idempotency']);

    expect(validateStructure(raw).ok).toBe(true);
  });

  it('deja que la regla de idempotencia, y no el esquema, rechace cabecera y cuerpo a la vez', () => {
    const raw = definitionWith([['checkout', 'idempotency'], { header: 'Idempotency-Key', body_field: 'key' }]);

    expect(validateStructure(raw).ok).toBe(true);
  });
});
