import { describe, expect, it } from 'vitest';
import { formatPath } from '../../../src/load/format-issues.js';
import { checkSameOrigin } from '../../../src/schema/rules/same-origin.js';
import {
  definitionWith,
  definitionWithout,
  validDefinition,
} from '../../helpers/definition-factory.js';

function paths(raw: unknown): string[] {
  return checkSameOrigin(raw).map((issue) => formatPath(issue.path));
}

describe('checkSameOrigin', () => {
  it('no reporta nada cuando todas las URL comparten origen con business.url', () => {
    expect(paths(validDefinition())).toEqual([]);
  });

  it('reporta la URL de un producto en otro host e indica el origen esperado', () => {
    const raw = definitionWith([['products', 0, 'url'], 'https://otra.example.com/p']);

    const issues = checkSameOrigin(raw);

    expect(issues.map((issue) => formatPath(issue.path))).toEqual(['products[0].url']);
    expect(issues[0]?.message).toContain('https://tienda.example.com');
  });

  it('reporta la política de envío en otro puerto', () => {
    const raw = definitionWith([['policies', 'shipping', 'url'], 'https://tienda.example.com:8443/envios']);

    expect(paths(raw)).toEqual(['policies.shipping.url']);
  });

  it('reporta la política de devolución en otro host', () => {
    const raw = definitionWith([['policies', 'return', 'url'], 'https://otra.example.com/d']);

    expect(paths(raw)).toEqual(['policies.return.url']);
  });

  it('ignora las URL ilegibles, que ya rechaza el esquema', () => {
    expect(paths(definitionWith([['products', 0, 'url'], 'no-es-una-url']))).toEqual([]);
  });

  it('no hace nada si falta business.url', () => {
    expect(paths(definitionWithout(['business', 'url']))).toEqual([]);
  });
});
