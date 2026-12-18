import { z } from 'zod';

const DEFAULT_MAX_TEXT_LENGTH = 300;
/** Por encima de este importe `toFixed(2)` acabaría escribiendo notación científica (p. ej. 1e+21). */
const MAX_PRICE = 1_000_000_000;
/** Separadores de línea y párrafo de Unicode y controles de dirección del texto: no son `\p{Cc}` pero también rompen líneas o falsean el orden. */
const LINE_AND_DIRECTION_CONTROLS = String.fromCharCode(
  0x2028, 0x2029, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069,
);
const CONTROL_CHARACTERS = new RegExp(`[\\p{Cc}${LINE_AND_DIRECTION_CONTROLS}]`, 'u');
const RESERVED_HOST =
  /^(?:localhost|(?:[a-z0-9-]+\.)*example\.(?:com|org|net)|(?:[a-z0-9-]+\.)+(?:test|example|invalid|localhost))$/;
const RESERVED_DOMAINS_HINT = 'example.com/.org/.net, *.test, *.example, *.invalid, *.localhost';
const EMAIL_PATTERN = /^[^@\s]+@([^@\s]+)$/;

/** Dominios reservados por RFC 2606 y RFC 6761: nunca resuelven a un negocio real. */
function isReservedHost(host: string): boolean {
  return RESERVED_HOST.test(host.toLowerCase());
}

function unreservedDomainMessage(host: string): string {
  return `el dominio «${host}» no es un dominio reservado para pruebas (${RESERVED_DOMAINS_HINT})`;
}

function describeUrlProblem(value: string): string | undefined {
  const url = URL.parse(value);
  if (url === null) {
    return 'debe ser una URL completa, p. ej. https://tienda.example.com';
  }
  if (url.protocol !== 'https:') {
    return 'debe usar https';
  }
  if (url.username !== '' || url.password !== '') {
    return 'no puede incluir credenciales';
  }
  if (/[\s()\p{Cc}]/u.test(value)) {
    return 'no puede contener espacios, paréntesis ni caracteres de control';
  }
  return isReservedHost(url.hostname) ? undefined : unreservedDomainMessage(url.hostname);
}

function describeEmailProblem(value: string): string | undefined {
  const domain = EMAIL_PATTERN.exec(value)?.[1];
  if (domain === undefined) {
    return 'debe ser un correo electrónico válido';
  }
  return isReservedHost(domain) ? undefined : unreservedDomainMessage(domain);
}

export const reservedHttpsUrl = z.string().superRefine((value, ctx) => {
  const problem = describeUrlProblem(value);
  if (problem !== undefined) {
    ctx.addIssue({ code: 'custom', message: problem });
  }
});

export const reservedEmail = z.string().superRefine((value, ctx) => {
  const problem = describeEmailProblem(value);
  if (problem !== undefined) {
    ctx.addIssue({ code: 'custom', message: problem });
  }
});

export function singleLineText(maxLength = DEFAULT_MAX_TEXT_LENGTH) {
  return z
    .string()
    .min(1, 'no puede estar vacío')
    .max(maxLength, `no puede superar ${maxLength} caracteres`)
    .refine((value) => !CONTROL_CHARACTERS.test(value), {
      error: 'no puede contener saltos de línea ni caracteres de control',
    })
    .refine((value) => value.trim() !== '', { error: 'no puede estar vacío' });
}

export const countryCode = z
  .string()
  .regex(/^[A-Z]{2}$/, 'debe ser un código de país ISO 3166-1 alfa-2 en mayúsculas, p. ej. ES');

export const currencyCode = z
  .string()
  .regex(/^[A-Z]{3}$/, 'debe ser un código de moneda ISO 4217 en mayúsculas, p. ej. EUR');

/** Comparar con `toFixed(2)` es exacto a cualquier escala; una tolerancia absoluta rechazaba importes válidos grandes. */
function hasAtMostTwoDecimals(value: number): boolean {
  return Number(value.toFixed(2)) === value;
}

const priceAmount = z
  .number()
  .min(0, 'debe ser un número no negativo')
  .max(MAX_PRICE, `no puede superar ${MAX_PRICE}`)
  .refine(hasAtMostTwoDecimals, { error: 'debe tener como máximo 2 decimales' });

export const money = z.strictObject({ amount: priceAmount, currency: currencyCode });

export const identifier = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,39}$/, 'debe empezar por una letra minúscula y usar solo minúsculas, números o _');

export const sku = z
  .string()
  .regex(/^[A-Za-z0-9._-]{1,64}$/, 'solo admite letras, números, punto, guion y guion bajo (máximo 64)');
