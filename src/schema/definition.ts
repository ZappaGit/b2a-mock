import { z } from 'zod';
import { es } from 'zod/locales';
import { fromZodIssues, type ValidationIssue } from '../load/format-issues.js';
import { auditSectionSchema } from './audit.js';
import { availabilitySchema } from './availability.js';
import {
  countryCode,
  money,
  reservedEmail,
  reservedHttpsUrl,
  singleLineText,
} from './primitives.js';

z.config(es());

const SCHEMA_VERSION = 1;

/**
 * Topes de tamaño: una definición real ocupa unos pocos KB, y sin ellos un fichero de 1 MiB podría
 * multiplicarse al generar el JSON-LD (productos por regiones) hasta agotar la memoria.
 */
const MAX_PRODUCTS = 500;
const MAX_REGIONS = 250;
const MAX_ENUM_VALUES = 100;
const MAX_AGENTS = 50;
const MAX_DISALLOW_PATHS = 100;
const tooManyMessage = (max: number): string => `no puede tener más de ${max} elementos`;

const TAX_TYPES = ['VAT', 'SALES_TAX', 'GST', 'NONE'] as const;
const ACCESS_POLICIES = ['allow', 'disallow'] as const;

const identifier = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,39}$/, 'debe empezar por una letra minúscula y usar solo minúsculas, números o _');
const sku = z
  .string()
  .regex(/^[A-Za-z0-9._-]{1,64}$/, 'solo admite letras, números, punto, guion y guion bajo (máximo 64)');
const headerName = z
  .string()
  .regex(/^[A-Za-z0-9-]{1,64}$/, 'debe ser un nombre de cabecera HTTP: letras, números y guiones');
const fieldName = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_.]{0,63}$/, 'debe ser un nombre de campo: letras, números, _ y .');
const agentToken = z
  .string()
  .regex(/^[A-Za-z0-9._-]{1,64}$/, 'debe ser un nombre de agente: letras, números, punto, guion y guion bajo');
const urlPath = z
  .string()
  .regex(/^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$/, 'debe empezar por / y no contener espacios ni saltos de línea');

function boundedInteger(min: number, max: number) {
  const message = `debe ser un número entero entre ${min} y ${max}`;
  return z.number().int(message).min(min, message).max(max, message);
}

const businessSchema = z.strictObject({
  name: singleLineText(120),
  description: singleLineText(),
  url: reservedHttpsUrl,
  contact: z.strictObject({ email: reservedEmail }),
});

const taxSchema = z.strictObject({
  jurisdiction: countryCode,
  type: z.enum(TAX_TYPES, { error: () => `debe ser uno de: ${TAX_TYPES.join(', ')}` }),
  rate_percent: z.number().min(0, 'debe estar entre 0 y 100').max(100, 'debe estar entre 0 y 100'),
  prices_include_tax: z.boolean(),
});

const productSchema = z.strictObject({
  sku,
  name: singleLineText(120),
  description: singleLineText(),
  url: reservedHttpsUrl,
  price: money,
  availability: availabilitySchema,
  fulfillment: identifier,
});

const policiesSchema = z.strictObject({
  return: z.strictObject({ days: boundedInteger(0, 365), url: reservedHttpsUrl, summary: singleLineText() }),
  shipping: z.strictObject({
    url: reservedHttpsUrl,
    regions: z
      .array(countryCode)
      .min(1, 'debe haber al menos una región')
      .max(MAX_REGIONS, tooManyMessage(MAX_REGIONS)),
    handling_days: boundedInteger(0, 60),
    cost: money,
    summary: singleLineText(),
  }),
});

const checkoutSchema = z.strictObject({
  approval_mode: identifier,
  idempotency: z
    .strictObject({ header: headerName.optional(), body_field: fieldName.optional() })
    .optional(),
});

const agentAccessSchema = z.strictObject({
  policy: z.enum(ACCESS_POLICIES, { error: () => `debe ser uno de: ${ACCESS_POLICIES.join(', ')}` }),
  agents: z
    .array(agentToken)
    .min(1, 'debe haber al menos un agente')
    .max(MAX_AGENTS, tooManyMessage(MAX_AGENTS))
    .optional(),
  disallow_paths: z.array(urlPath).max(MAX_DISALLOW_PATHS, tooManyMessage(MAX_DISALLOW_PATHS)).optional(),
});

const definitionSchema = z.strictObject({
  schema_version: z.literal(SCHEMA_VERSION, {
    error: (issue) =>
      issue.input === undefined
        ? 'es obligatorio'
        : `versión de esquema no soportada: se esperaba ${SCHEMA_VERSION}`,
  }),
  business: businessSchema,
  tax: taxSchema,
  products: z
    .array(productSchema)
    .min(1, 'debe haber al menos un producto')
    .max(MAX_PRODUCTS, tooManyMessage(MAX_PRODUCTS)),
  policies: policiesSchema,
  checkout: checkoutSchema,
  enums: z.record(
    identifier,
    z.array(identifier).min(1, 'debe tener al menos un valor').max(MAX_ENUM_VALUES, tooManyMessage(MAX_ENUM_VALUES)),
  ),
  agent_access: agentAccessSchema.optional(),
  audit: auditSectionSchema.optional(),
});

export type Definition = z.infer<typeof definitionSchema>;
export type Product = Definition['products'][number];

export type StructureResult =
  | { readonly ok: true; readonly definition: Definition }
  | { readonly ok: false; readonly issues: readonly ValidationIssue[] };

/** Fase estructural: forma y tipos. Las reglas entre campos se ejecutan aparte. */
export function validateStructure(raw: unknown): StructureResult {
  const result = definitionSchema.safeParse(raw);
  return result.success
    ? { ok: true, definition: result.data }
    : { ok: false, issues: fromZodIssues(result.error.issues) };
}
