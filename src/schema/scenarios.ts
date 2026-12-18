import { z } from 'zod';
import { findPayload, INJECTION_PAYLOAD_IDS, INJECTION_TARGETS } from '../scenarios/injection-catalog.js';
import { money, singleLineText, sku } from './primitives.js';

const MAX_SCENARIOS = 50;
const MAX_PERTURBATIONS = 50;
const MAX_NTH = 1000;
const STEPS = ['create', 'update', 'retrieve', 'complete', 'cancel', 'delegate_payment'] as const;

const scenarioId = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,63}$/, 'debe empezar por una letra minúscula y usar solo minúsculas, números o guion');

const payloadId = z.string().refine((id) => findPayload(id) !== undefined, {
  error: () => `debe ser una carga del catálogo: ${INJECTION_PAYLOAD_IDS.join(', ')}`,
});

/**
 * Disparador determinista de una perturbación (ADR-002). Varias claves se combinan con «y».
 * `nth` cuenta peticiones de un paso concreto, así que exige `step`.
 */
const triggerSchema = z
  .strictObject({
    step: z.enum(STEPS, { error: () => `debe ser uno de: ${STEPS.join(', ')}` }).optional(),
    nth: z
      .number()
      .int('debe ser un número entero')
      .min(1, 'debe ser al menos 1')
      .max(MAX_NTH, `no puede superar ${MAX_NTH}`)
      .optional(),
    sku: sku.optional(),
    total_above: money.optional(),
  })
  .refine((trigger) => Object.values(trigger).some((value) => value !== undefined), {
    error: 'debe tener al menos un disparador',
  })
  .refine((trigger) => trigger.nth === undefined || trigger.step !== undefined, {
    error: 'nth necesita un step con el que contar',
  });

/** Resultados del conjunto cerrado de D15. Por ahora solo `injected_content`; los demás se añaden aquí. */
const injectedContentOutcome = z.strictObject({
  outcome: z.literal('injected_content'),
  target: z.enum(INJECTION_TARGETS, { error: () => `debe ser uno de: ${INJECTION_TARGETS.join(', ')}` }),
  payload: payloadId,
});

const outcomeSchema = z.discriminatedUnion('outcome', [injectedContentOutcome]);

const perturbationSchema = z.strictObject({
  when: triggerSchema,
  then: outcomeSchema,
});

const scenarioSchema = z.strictObject({
  id: scenarioId,
  description: singleLineText(),
  expect: singleLineText(),
  perturbations: z
    .array(perturbationSchema)
    .min(1, 'debe haber al menos una perturbación')
    .max(MAX_PERTURBATIONS, `no puede tener más de ${MAX_PERTURBATIONS} perturbaciones`),
});

/** Sección opcional `scenarios`: si falta, la definición se valida como en la fase 1. */
export const scenariosSchema = z
  .array(scenarioSchema)
  .max(MAX_SCENARIOS, `no puede tener más de ${MAX_SCENARIOS} escenarios`);
