import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  countryCode,
  currencyCode,
  money,
  reservedEmail,
  reservedHttpsUrl,
  singleLineText,
} from '../../../src/schema/primitives.js';

function firstMessage(schema: z.ZodType, value: unknown): string | undefined {
  const result = schema.safeParse(value);
  return result.success ? undefined : result.error.issues[0]?.message;
}

describe('reservedHttpsUrl', () => {
  it.each([
    'https://tienda.example.com/productos/demo-001',
    'https://example.org',
    'https://tienda.test',
    'https://api.mi-tienda.example',
    'https://localhost',
  ])('acepta la URL de dominio reservado %s', (url) => {
    expect(reservedHttpsUrl.safeParse(url).success).toBe(true);
  });

  it.each([
    ['https://example.com.evil.io', 'dominio reservado'],
    ['https://evil.io', 'dominio reservado'],
    ['https://schema.org/InStock', 'dominio reservado'],
    ['http://tienda.example.com', 'https'],
    ['javascript:alert(1)', 'https'],
    ['https://usuario:clave@tienda.example.com', 'credenciales'],
    ['tienda.example.com', 'URL completa'],
    ['', 'URL completa'],
    ['https://tienda.example.com/a(b)', 'paréntesis'],
    ['https://tienda.example.com/a b', 'espacios'],
    [`https://tienda.example.com/p${String.fromCharCode(0x1b)}[2J`, 'control'],
  ])('rechaza %j con un motivo claro', (url, fragment) => {
    expect(firstMessage(reservedHttpsUrl, url)).toContain(fragment);
  });
});

describe('reservedEmail', () => {
  it('acepta un correo de dominio reservado', () => {
    expect(reservedEmail.safeParse('contacto@tienda.example.com').success).toBe(true);
  });

  it.each([
    ['persona@gmail.com', 'dominio reservado'],
    ['sin-arroba', 'correo'],
    ['dos palabras@tienda.example.com', 'correo'],
  ])('rechaza %j', (email, fragment) => {
    expect(firstMessage(reservedEmail, email)).toContain(fragment);
  });
});

describe('singleLineText', () => {
  it('acepta texto con tildes y símbolos', () => {
    expect(singleLineText().safeParse('Cafetera ñandú — 100 % sintética').success).toBe(true);
  });

  it.each([
    'línea1\nlínea2',
    'a\rb',
    `a${String.fromCharCode(0x2028)}b`,
    'a\u0000b',
    `a${String.fromCharCode(0x85)}b`,
    `a${String.fromCharCode(0x202e)}b`,
  ])(
    'rechaza saltos de línea y caracteres de control: %j',
    (text) => {
      expect(firstMessage(singleLineText(), text)).toContain('saltos de línea');
    },
  );

  it('rechaza el texto vacío', () => {
    expect(firstMessage(singleLineText(), '')).toContain('vacío');
  });

  it('rechaza el texto formado solo por espacios', () => {
    expect(firstMessage(singleLineText(), '   ')).toContain('vacío');
  });

  it('rechaza el texto que supera la longitud máxima', () => {
    expect(firstMessage(singleLineText(5), 'abcdef')).toContain('5 caracteres');
  });
});

describe('countryCode y currencyCode', () => {
  it.each(['ES', 'NO', 'US'])('acepta el código de país %s', (code) => {
    expect(countryCode.safeParse(code).success).toBe(true);
  });

  it.each(['es', 'ESP', 'E'])('rechaza el código de país %j', (code) => {
    expect(firstMessage(countryCode, code)).toContain('ISO 3166-1');
  });

  it('acepta una moneda ISO 4217 y rechaza una en minúsculas', () => {
    expect(currencyCode.safeParse('EUR').success).toBe(true);
    expect(firstMessage(currencyCode, 'eur')).toContain('ISO 4217');
  });
});

describe('money', () => {
  it.each([
    { amount: 49.9, currency: 'EUR' },
    { amount: 0, currency: 'USD' },
    { amount: 134308326.08, currency: 'EUR' },
  ])(
    'acepta el importe %j',
    (value) => {
      expect(money.safeParse(value).success).toBe(true);
    },
  );

  it('rechaza más de dos decimales y señala el campo importe', () => {
    const result = money.safeParse({ amount: 49.999, currency: 'EUR' });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['amount']);
    expect(result.error?.issues[0]?.message).toContain('2 decimales');
  });

  it('rechaza un importe negativo', () => {
    expect(firstMessage(money, { amount: -1, currency: 'EUR' })).toContain('no negativo');
  });

  it('rechaza un importe que toFixed escribiría en notación científica', () => {
    expect(firstMessage(money, { amount: 1e21, currency: 'EUR' })).toContain('superar');
  });
});
