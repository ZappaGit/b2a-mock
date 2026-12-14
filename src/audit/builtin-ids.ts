/** Identificadores de los 8 puntos por defecto. Datos puros: los usa también el esquema del fichero de definición. */
export const BUILTIN_POINT_IDS = [
  'business-identity',
  'product-offer',
  'price-currency-tax',
  'return-shipping-policies',
  'llms-txt',
  'robots-sitemap',
  'programmatic-interfaces',
  'delegated-payment-identity',
] as const;

type BuiltinPointId = (typeof BUILTIN_POINT_IDS)[number];

/** Puntos que la fase 1 no puede comprobar con ficheros estáticos. */
export const NOT_APPLICABLE_POINT_IDS: readonly BuiltinPointId[] = [
  'programmatic-interfaces',
  'delegated-payment-identity',
];
