import { describe, expect, it } from 'vitest';
import { canonicalJson } from '../../../src/acp/canonical-json.js';

const parse = (text: string): unknown => JSON.parse(text);

describe('canonicalJson (equivalencia de peticiones, RFC §6.2)', () => {
  it('ignora el orden de las claves', () => {
    expect(canonicalJson(parse('{"a":1,"b":{"x":1,"y":2}}'))).toBe(
      canonicalJson(parse('{"b":{"y":2,"x":1},"a":1}')),
    );
  });

  it('trata 1.0 y 1 como iguales', () => {
    expect(canonicalJson(parse('{"amount":1.0}'))).toBe(canonicalJson(parse('{"amount":1}')));
  });

  it('distingue null de una clave ausente', () => {
    expect(canonicalJson(parse('{"note":null}'))).not.toBe(canonicalJson(parse('{}')));
  });

  it('es sensible al orden de los arrays', () => {
    expect(canonicalJson(parse('{"items":[1,2]}'))).not.toBe(canonicalJson(parse('{"items":[2,1]}')));
  });

  it('serializa cadenas con escapes JSON válidos', () => {
    expect(canonicalJson(parse('{"name":"Café \\"Sintético\\""}'))).toBe('{"name":"Café \\"Sintético\\""}');
  });
});
