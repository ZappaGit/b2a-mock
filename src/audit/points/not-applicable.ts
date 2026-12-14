import type { AuditPoint } from '../types.js';

/** La fase 1 solo genera ficheros estáticos: estos puntos se informan como no aplicables, nunca como aprobados. */
export const programmaticInterfacesPoint: AuditPoint = {
  id: 'programmatic-interfaces',
  title: 'Interfaces programáticas (catálogo, carrito, checkout)',
  severity: 'fail',
  recommendation: 'Se podrá comprobar contra el servidor mock de la fase 2.',
  checks: [],
  notApplicableReason: 'requiere un servidor mock en ejecución (fase 2); no se puede comprobar con ficheros estáticos',
};

export const delegatedPaymentIdentityPoint: AuditPoint = {
  id: 'delegated-payment-identity',
  title: 'Pago delegado, identidad y permisos',
  severity: 'fail',
  recommendation: 'Se podrá comprobar contra los servidores mock de las fases 2 y 3.',
  checks: [],
  notApplicableReason:
    'requiere servidores de pago y de autorización mock (fases 2 y 3); no se puede comprobar con ficheros estáticos',
};
