import type { PathSegment } from '../../src/load/format-issues.js';

type Container = Record<string | number, unknown>;
type Change = readonly [path: readonly PathSegment[], value: unknown];

/** Definición sintética mínima y válida. Devuelve un objeto nuevo en cada llamada. */
export function validDefinition(): Record<string, unknown> {
  return {
    schema_version: 1,
    business: {
      name: 'Tienda Sintética Demo',
      description: 'Comercio ficticio para pruebas de agentes de compra.',
      url: 'https://tienda.example.com',
      contact: { email: 'contacto@tienda.example.com' },
    },
    tax: { jurisdiction: 'ES', type: 'VAT', rate_percent: 21, prices_include_tax: true },
    products: [
      {
        sku: 'DEMO-001',
        name: 'Cafetera de demostración',
        description: 'Producto ficticio para pruebas.',
        url: 'https://tienda.example.com/productos/demo-001',
        price: { amount: 49.9, currency: 'EUR' },
        availability: 'https://schema.org/InStock',
        fulfillment: 'shipping',
      },
    ],
    policies: {
      return: {
        days: 30,
        url: 'https://tienda.example.com/devoluciones',
        summary: 'Devolución gratuita en 30 días.',
      },
      shipping: {
        url: 'https://tienda.example.com/envios',
        regions: ['ES'],
        handling_days: 2,
        cost: { amount: 4.95, currency: 'EUR' },
        summary: 'Envío en 2-4 días laborables.',
      },
    },
    checkout: { approval_mode: 'manual', idempotency: { header: 'Idempotency-Key' } },
    enums: {
      approval_mode: ['auto', 'manual', 'threshold'],
      fulfillment_type: ['shipping', 'pickup'],
    },
    agent_access: {
      policy: 'allow',
      agents: ['GPTBot', 'ClaudeBot'],
      disallow_paths: ['/checkout'],
    },
  };
}

function parentOf(root: Container, path: readonly PathSegment[]): Container {
  return path.slice(0, -1).reduce<Container>((node, segment) => node[segment] as Container, root);
}

function lastSegment(path: readonly PathSegment[]): PathSegment {
  const last = path[path.length - 1];
  if (last === undefined) {
    throw new Error('la ruta no puede estar vacía');
  }
  return last;
}

/** Definición válida con los valores indicados sustituidos o añadidos. */
export function definitionWith(...changes: readonly Change[]): Record<string, unknown> {
  const root = validDefinition();
  for (const [path, value] of changes) {
    parentOf(root, path)[lastSegment(path)] = value;
  }
  return root;
}

/** Definición válida sin las claves indicadas. */
export function definitionWithout(
  ...paths: readonly (readonly PathSegment[])[]
): Record<string, unknown> {
  const root = validDefinition();
  for (const path of paths) {
    delete parentOf(root, path)[lastSegment(path)];
  }
  return root;
}
