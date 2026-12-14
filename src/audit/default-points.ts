import type { AuditPoint } from './types.js';
import {
  llmsTxtPoint,
  returnShippingPoliciesPoint,
  robotsSitemapPoint,
} from './points/discovery.js';
import { delegatedPaymentIdentityPoint, programmaticInterfacesPoint } from './points/not-applicable.js';
import {
  businessIdentityPoint,
  priceCurrencyTaxPoint,
  productOfferPoint,
} from './points/structured-data.js';

/**
 * Los 8 puntos de preparación B2A por defecto.
 *
 * SUPUESTO PROPIO: ni ADR-001 ni businesstoagent.com enumeran 8 puntos, así que esta lista la define
 * el proyecto a partir de lo que se puede comprobar con ficheros estáticos. No es una norma ni una
 * certificación, y aprobar estos puntos no declara conformidad con ACP, UCP ni ninguna otra especificación.
 */
export const DEFAULT_POINTS: readonly AuditPoint[] = [
  businessIdentityPoint,
  productOfferPoint,
  priceCurrencyTaxPoint,
  returnShippingPoliciesPoint,
  llmsTxtPoint,
  robotsSitemapPoint,
  programmaticInterfacesPoint,
  delegatedPaymentIdentityPoint,
];
