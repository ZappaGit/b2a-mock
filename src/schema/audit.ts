import { z } from 'zod';
import { ARTIFACT_FILE_NAME_LIST } from '../build/artifact-names.js';
import { singleLineText } from './primitives.js';

const MAX_MIN_COUNT = 100;
const MAX_SEARCH_TEXT_LENGTH = 200;

const pointId = z
  .string()
  .regex(/^[a-z][a-z0-9-]{1,40}$/, 'debe empezar por una letra minúscula y usar minúsculas, números o guiones (2 a 41 caracteres)');
const severity = z.enum(['fail', 'warn'], { error: () => 'debe ser fail o warn' });

/** `file` solo admite los cuatro nombres fijos: no se acepta ninguna ruta. */
const artifactFile = z.enum(ARTIFACT_FILE_NAME_LIST, {
  error: () => `debe ser uno de: ${ARTIFACT_FILE_NAME_LIST.join(', ')}`,
});

const minCount = z
  .number()
  .int(`debe ser un número entero entre 1 y ${MAX_MIN_COUNT}`)
  .min(1, `debe ser un número entero entre 1 y ${MAX_MIN_COUNT}`)
  .max(MAX_MIN_COUNT, `debe ser un número entero entre 1 y ${MAX_MIN_COUNT}`);

/** Conjunto cerrado de comprobaciones declarativas: sin expresiones regulares ni código del usuario. */
const checkSchema = z.discriminatedUnion(
  'kind',
  [
    z.strictObject({ kind: z.literal('file-exists'), file: artifactFile }),
    z.strictObject({
      kind: z.literal('text-contains'),
      file: artifactFile,
      text: singleLineText(MAX_SEARCH_TEXT_LENGTH),
    }),
    z.strictObject({
      kind: z.literal('jsonld-type'),
      type_name: z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,63}$/, 'debe ser un nombre de tipo de schema.org, p. ej. Product'),
      min_count: minCount.optional(),
    }),
  ],
  { error: () => 'tipo de comprobación desconocido: usa file-exists, text-contains o jsonld-type' },
);

const overrideSchema = z.strictObject({
  id: pointId,
  enabled: z.boolean().optional(),
  severity: severity.optional(),
});

const customPointSchema = z.strictObject({
  id: pointId,
  title: singleLineText(120),
  severity: severity.optional(),
  recommendation: singleLineText(),
  checks: z.array(checkSchema).min(1, 'debe tener al menos una comprobación'),
});

export const auditSectionSchema = z.strictObject({
  overrides: z.array(overrideSchema).optional(),
  points: z.array(customPointSchema).optional(),
});

export type AuditSection = z.infer<typeof auditSectionSchema>;
export type CheckSpec = z.infer<typeof checkSchema>;
