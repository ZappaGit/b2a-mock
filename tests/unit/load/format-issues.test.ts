import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { formatIssue, formatPath, fromZodIssues } from '../../../src/load/format-issues.js';

describe('formatPath', () => {
  it('une claves con puntos y escribe los índices entre corchetes', () => {
    expect(formatPath(['products', 0, 'price', 'currency'])).toBe('products[0].price.currency');
  });

  it('devuelve (raíz) cuando la ruta está vacía', () => {
    expect(formatPath([])).toBe('(raíz)');
  });

  it('empieza por el índice cuando el primer segmento es numérico', () => {
    expect(formatPath([1, 'name'])).toBe('[1].name');
  });
});

describe('formatIssue', () => {
  it('escribe ruta y motivo sin línea cuando no se conoce', () => {
    const text = formatIssue({ path: ['tax', 'type'], message: 'valor no permitido' });

    expect(text).toBe('tax.type: valor no permitido');
  });

  it('añade la línea cuando se conoce', () => {
    const text = formatIssue({
      path: ['products', 0, 'availability'],
      message: 'debe ser una URL completa',
      line: 14,
    });

    expect(text).toBe('products[0].availability: debe ser una URL completa (línea 14)');
  });

  it('añade línea y columna a los errores de sintaxis', () => {
    const text = formatIssue({
      path: [],
      message: 'clave duplicada',
      syntax: true,
      line: 2,
      column: 1,
    });

    expect(text).toBe('(sintaxis): clave duplicada (línea 2, columna 1)');
  });
});

describe('fromZodIssues', () => {
  it('conserva la ruta y el mensaje de un error de campo', () => {
    const result = z.object({ name: z.string() }).safeParse({});

    const issues = fromZodIssues(result.error?.issues ?? []);

    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toEqual(['name']);
    expect(issues[0]?.message.length).toBeGreaterThan(0);
  });

  it('expande las claves desconocidas en un error por clave, con su ruta completa', () => {
    const schema = z.object({ business: z.strictObject({ name: z.string() }) });

    const result = schema.safeParse({ business: { name: 'x', extra: 1, otra: 2 } });
    const issues = fromZodIssues(result.error?.issues ?? []);

    expect(issues.map((issue) => issue.path)).toEqual([
      ['business', 'extra'],
      ['business', 'otra'],
    ]);
    expect(issues.map((issue) => issue.message)).toEqual([
      'clave desconocida «extra»',
      'clave desconocida «otra»',
    ]);
  });
});
