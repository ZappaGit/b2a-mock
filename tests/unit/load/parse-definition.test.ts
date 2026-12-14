import { describe, expect, it } from 'vitest';
import type { ValidationIssue } from '../../../src/load/format-issues.js';
import { parseDefinition } from '../../../src/load/parse-definition.js';

function parseOk(source: string) {
  const result = parseDefinition(source);
  if (!result.ok) {
    throw new Error(`se esperaba un parseo correcto: ${JSON.stringify(result.issues)}`);
  }
  return result;
}

function parseIssues(source: string): readonly ValidationIssue[] {
  const result = parseDefinition(source);
  if (result.ok) {
    throw new Error('se esperaba un error de parseo');
  }
  return result.issues;
}

describe('parseDefinition: lectura de YAML y JSON', () => {
  it('produce el mismo valor para YAML y JSON equivalentes', () => {
    const fromYaml = parseOk('a: 1\nb:\n  - x\n  - y\n');
    const fromJson = parseOk('{"a": 1, "b": ["x", "y"]}');

    expect(fromYaml.value).toEqual({ a: 1, b: ['x', 'y'] });
    expect(fromJson.value).toEqual(fromYaml.value);
  });

  it('acepta JSON con tabuladores como sangría', () => {
    const result = parseOk('{\n\t"a": 1\n}\n');

    expect(result.value).toEqual({ a: 1 });
  });

  it('conserva NO como texto y no como booleano', () => {
    const result = parseOk('country: NO\nflag: true\n');

    expect(result.value).toEqual({ country: 'NO', flag: true });
  });
});

describe('parseDefinition: entradas rechazadas', () => {
  it('rechaza una clave duplicada indicando la línea', () => {
    const issues = parseIssues('a: 1\na: 2\n');

    expect(issues[0]).toMatchObject({ syntax: true, line: 2 });
    expect(issues[0]?.message).toContain('clave duplicada');
  });

  it('detecta una clave duplicada dentro de un mapa anidado indicando su línea', () => {
    const issues = parseIssues('x:\n  k: 1\n  k: 2\n');

    expect(issues[0]).toMatchObject({ syntax: true, line: 3 });
    expect(issues[0]?.message).toContain('clave duplicada');
  });

  it('analiza sin coste cuadrático un mapa con 20 000 claves', () => {
    const source = Array.from({ length: 20_000 }, (_unused, index) => `clave_${index}: ${index}`).join('\n');

    const start = performance.now();
    const result = parseDefinition(source);

    expect(result.ok).toBe(true);
    // Lineal: unos 0,2 s sueltos y menos de 2 s bajo la carga de la cobertura. El coste cuadrático tardaba 7,9 s.
    expect(performance.now() - start).toBeLessThan(3000);
  });

  it('rechaza los alias YAML indicando la línea', () => {
    const issues = parseIssues('a: &x [1]\nb: *x\n');

    expect(issues[0]).toMatchObject({ syntax: true, line: 2 });
    expect(issues[0]?.message).toContain('alias');
  });

  it.each(['', '   \n', '# solo un comentario\n'])('rechaza un fichero vacío: %j', (source) => {
    const issues = parseIssues(source);

    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain('el fichero está vacío');
  });

  it('rechaza más de un documento YAML', () => {
    const issues = parseIssues('a: 1\n---\nb: 2\n');

    expect(issues[0]?.syntax).toBe(true);
    expect(issues[0]?.message).toContain('varios documentos');
  });

  it('rechaza las etiquetas YAML personalizadas', () => {
    const issues = parseIssues('a: !custom x\n');

    expect(issues[0]?.syntax).toBe(true);
    expect(issues[0]?.message).toContain('etiqueta');
  });

  it('informa de un error de sintaxis con línea y columna', () => {
    const issues = parseIssues('a: [1, 2\n');

    expect(issues[0]?.syntax).toBe(true);
    expect(issues[0]?.line).toBeTypeOf('number');
    expect(issues[0]?.column).toBeTypeOf('number');
  });
});

describe('parseDefinition: localizador de líneas', () => {
  const source = 'products:\n  - sku: A\n    availability: InStock\n';

  it('devuelve la línea del nodo señalado por la ruta', () => {
    const { locateLine } = parseOk(source);

    expect(locateLine(['products', 0, 'availability'])).toBe(3);
  });

  it('usa el antecesor más cercano cuando la ruta no existe', () => {
    const { locateLine } = parseOk(source);

    expect(locateLine(['products', 0, 'price', 'currency'])).toBe(2);
  });

  it('no devuelve línea para la raíz', () => {
    const { locateLine } = parseOk(source);

    expect(locateLine([])).toBeUndefined();
  });
});
