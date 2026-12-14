import { describe, expect, it } from 'vitest';
import { compileCheck } from '../../../src/audit/checks/declarative.js';
import { goldenBundle, withoutFile } from '../../helpers/audit-bundle.js';

const bundle = await goldenBundle();

describe('compileCheck: file-exists', () => {
  const check = compileCheck({ kind: 'file-exists', file: 'llms.txt' });

  it('se cumple cuando el fichero existe', () => {
    expect(check(bundle)).toEqual([{ passed: true, message: 'llms.txt existe' }]);
  });

  it('falla cuando el fichero no existe', () => {
    expect(check(withoutFile(bundle, 'llms.txt'))).toEqual([
      { passed: false, message: 'falta el fichero llms.txt' },
    ]);
  });
});

describe('compileCheck: text-contains', () => {
  it('se cumple cuando el fichero contiene el texto', () => {
    const outcomes = compileCheck({ kind: 'text-contains', file: 'llms.txt', text: 'Política de devoluciones' })(bundle);

    expect(outcomes).toEqual([{ passed: true, message: 'llms.txt contiene «Política de devoluciones»' }]);
  });

  it('falla cuando el texto no aparece', () => {
    const outcomes = compileCheck({ kind: 'text-contains', file: 'llms.txt', text: 'garantía' })(bundle);

    expect(outcomes).toEqual([{ passed: false, message: 'llms.txt no contiene «garantía»' }]);
  });

  it('falla indicando que falta el fichero', () => {
    const outcomes = compileCheck({ kind: 'text-contains', file: 'robots.txt', text: 'x' })(withoutFile(bundle, 'robots.txt'));

    expect(outcomes).toEqual([{ passed: false, message: 'falta el fichero robots.txt' }]);
  });

  it('busca el texto literal y no lo interpreta como expresión regular', () => {
    const outcomes = compileCheck({ kind: 'text-contains', file: 'llms.txt', text: '.*' })(bundle);

    expect(outcomes[0]?.passed).toBe(false);
  });
});

describe('compileCheck: jsonld-type', () => {
  it('cuenta los nodos del tipo y se cumple con el mínimo indicado', () => {
    const outcomes = compileCheck({ kind: 'jsonld-type', type_name: 'Product', min_count: 2 })(bundle);

    expect(outcomes).toEqual([{ passed: true, message: '2 nodos de tipo Product (mínimo 2)' }]);
  });

  it('falla cuando hay menos nodos que el mínimo', () => {
    const outcomes = compileCheck({ kind: 'jsonld-type', type_name: 'Product', min_count: 3 })(bundle);

    expect(outcomes).toEqual([{ passed: false, message: '2 nodos de tipo Product (se esperaban al menos 3)' }]);
  });

  it('exige al menos un nodo cuando no se indica min_count', () => {
    expect(compileCheck({ kind: 'jsonld-type', type_name: 'Review' })(bundle)[0]?.passed).toBe(false);
    expect(compileCheck({ kind: 'jsonld-type', type_name: 'OnlineStore' })(bundle)[0]?.passed).toBe(true);
  });

  it('informa de que el JSON-LD no se puede leer', () => {
    const outcomes = compileCheck({ kind: 'jsonld-type', type_name: 'Product' })(withoutFile(bundle, 'structured-data.jsonld'));

    expect(outcomes).toEqual([{ passed: false, message: 'falta el fichero structured-data.jsonld' }]);
  });
});
