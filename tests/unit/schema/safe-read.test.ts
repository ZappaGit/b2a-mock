import { describe, expect, it } from 'vitest';
import { asArray, asRecord, asString, dig } from '../../../src/schema/rules/safe-read.js';

describe('dig', () => {
  it('navega por objetos y arrays hasta el valor', () => {
    expect(dig({ a: [{ b: 1 }] }, 'a', 0, 'b')).toBe(1);
  });

  it('devuelve el propio valor cuando no se indica ruta', () => {
    expect(dig(7)).toBe(7);
  });

  it.each([
    [{ a: 1 }, ['a', 'b']],
    [null, ['a']],
    [undefined, ['a']],
    [{ a: [1] }, ['a', 3]],
    ['texto', ['length']],
  ] as const)('devuelve undefined si el camino no existe: %j', (value, path) => {
    expect(dig(value, ...path)).toBeUndefined();
  });

  it.each(['constructor', '__proto__', 'toString'])(
    'ignora la propiedad heredada del prototipo %s',
    (key) => {
      expect(dig({}, key)).toBeUndefined();
    },
  );
});

describe('asRecord, asArray y asString', () => {
  it('reconocen su tipo y descartan los demás', () => {
    expect(asRecord({ a: 1 })).toEqual({ a: 1 });
    expect(asRecord([])).toBeUndefined();
    expect(asRecord(null)).toBeUndefined();
    expect(asArray([1])).toEqual([1]);
    expect(asArray({})).toBeUndefined();
    expect(asString('x')).toBe('x');
    expect(asString(1)).toBeUndefined();
  });
});
