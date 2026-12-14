import { z } from 'zod';

/** Miembros de https://schema.org/ItemAvailability, contrastados con la página oficial. */
const ITEM_AVAILABILITY_VALUES = [
  'BackOrder',
  'Discontinued',
  'InStock',
  'InStoreOnly',
  'LimitedAvailability',
  'MadeToOrder',
  'OnlineOnly',
  'OutOfStock',
  'PreOrder',
  'PreSale',
  'Reserved',
  'SoldOut',
] as const;

const SCHEMA_ORG_BASE = 'https://schema.org/';
const EXAMPLE_URL = `${SCHEMA_ORG_BASE}InStock`;
const DOMAIN_ONLY = /^(?:https?:\/\/)?schema\.org\/?$/i;
const SCHEMA_ORG_URL = /^(https?):\/\/schema\.org\/(.+)$/i;

export const AVAILABILITY_URLS: readonly string[] = ITEM_AVAILABILITY_VALUES.map(
  (value) => `${SCHEMA_ORG_BASE}${value}`,
);

const AVAILABILITY_SET: ReadonlySet<string> = new Set(AVAILABILITY_URLS);

function findValueIgnoringCase(name: string): string | undefined {
  return ITEM_AVAILABILITY_VALUES.find((value) => value.toLowerCase() === name.toLowerCase());
}

function explainSchemaOrgUrl(input: string): string | undefined {
  const match = SCHEMA_ORG_URL.exec(input);
  const known = findValueIgnoringCase(match?.[2] ?? '');
  if (match === null || known === undefined) {
    return undefined;
  }
  const suggestion = `${SCHEMA_ORG_BASE}${known}`;
  return match[1]?.toLowerCase() === 'http'
    ? `usa https: «${suggestion}»`
    : `¿quisiste decir «${suggestion}»?`;
}

export function explainAvailabilityError(input: unknown): string {
  if (typeof input !== 'string') {
    return `debe ser una URL completa de schema.org, p. ej. ${EXAMPLE_URL}`;
  }
  if (DOMAIN_ONLY.test(input)) {
    return `solo se indica el dominio: falta el valor, p. ej. ${EXAMPLE_URL}`;
  }
  const bare = findValueIgnoringCase(input);
  if (bare !== undefined) {
    return `usa la URL completa «${SCHEMA_ORG_BASE}${bare}» en lugar de «${input}»`;
  }
  return (
    explainSchemaOrgUrl(input) ??
    `valor no válido «${input}»; valores permitidos: ${AVAILABILITY_URLS.join(', ')}`
  );
}

export const availabilitySchema = z.string().superRefine((value, ctx) => {
  if (!AVAILABILITY_SET.has(value)) {
    ctx.addIssue({ code: 'custom', message: explainAvailabilityError(value) });
  }
});
