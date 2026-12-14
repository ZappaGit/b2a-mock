import { describe, expect, it } from 'vitest';
import {
  assertSafeToken,
  escapeMarkdownText,
  escapeXml,
  jsonForHtml,
  singleLine,
} from '../../../src/build/sanitize.js';

const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);
const NUL = String.fromCharCode(0);

describe('singleLine', () => {
  it.each([
    ['a\r\nb\tc', 'a b c'],
    ['a \n  b', 'a b'],
    [`a${LINE_SEPARATOR}b${PARAGRAPH_SEPARATOR}c`, 'a b c'],
    [`a${NUL}b`, 'a b'],
    ['  recortado  ', 'recortado'],
    ['Cafetera ñandú', 'Cafetera ñandú'],
  ])('convierte %j en una sola línea: %j', (input, expected) => {
    expect(singleLine(input)).toBe(expected);
  });
});

describe('escapeXml', () => {
  it('escapa los cinco caracteres especiales de XML', () => {
    expect(escapeXml(`<a href="x">&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;');
  });

  it('deja intacto el texto sin caracteres especiales', () => {
    expect(escapeXml('https://tienda.example.com/p')).toBe('https://tienda.example.com/p');
  });
});

describe('escapeMarkdownText', () => {
  it('escapa corchetes, paréntesis y barra invertida', () => {
    expect(escapeMarkdownText('a [b](c) \\d')).toBe('a \\[b\\]\\(c\\) \\\\d');
  });

  it('escapa < y > para que el HTML crudo no se interprete', () => {
    expect(escapeMarkdownText('<img src=x onerror=alert(1)>')).toBe('\\<img src=x onerror=alert\\(1\\)\\>');
  });
});

describe('jsonForHtml', () => {
  it('serializa con sangría de dos espacios', () => {
    expect(jsonForHtml({ a: 1 })).toBe('{\n  "a": 1\n}');
  });

  it('escapa <, > y & para que el JSON sea seguro dentro de un script HTML', () => {
    const value = { name: '</script><b>&' };

    const text = jsonForHtml(value);

    expect(text).not.toMatch(/[<>&]/);
    expect(text).toContain('\\u003c/script\\u003e');
    expect(JSON.parse(text)).toEqual(value);
  });

  it('escapa los separadores de línea y de párrafo de Unicode', () => {
    const text = jsonForHtml({ a: `x${LINE_SEPARATOR}y${PARAGRAPH_SEPARATOR}z` });

    expect(text).toContain('\\u2028');
    expect(text).toContain('\\u2029');
    expect(text).not.toContain(LINE_SEPARATOR);
  });
});

describe('assertSafeToken', () => {
  it('devuelve el valor cuando no tiene espacios ni caracteres de control', () => {
    expect(assertSafeToken('GPTBot', 'agente')).toBe('GPTBot');
  });

  it.each(['GPTBot\nDisallow: /', 'dos palabras', `a${LINE_SEPARATOR}b`, `a${NUL}b`, ''])(
    'rechaza %j indicando de qué valor se trata',
    (value) => {
      expect(() => assertSafeToken(value, 'agente')).toThrow(/agente/);
    },
  );
});
