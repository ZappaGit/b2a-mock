/**
 * Reloj controlable del mock. Parte de un reloj base (el real en `serve`) y suma un desplazamiento que
 * el endpoint de control puede adelantar para probar caducidades sin esperar. El núcleo y la
 * idempotencia usan la misma instancia, así que ven el mismo tiempo.
 */
export interface Clock {
  now(): number;
  /** Adelanta el reloj en milisegundos enteros no negativos. Nunca retrocede. */
  advance(milliseconds: number): void;
  /** Vuelve al reloj base, para que cada ejecución empiece igual (D29). */
  reset(): void;
}

export function createClock(base: () => number): Clock {
  let offset = 0;
  return {
    now: () => base() + offset,
    advance(milliseconds) {
      if (!Number.isSafeInteger(milliseconds) || milliseconds < 0) {
        throw new RangeError(`el reloj solo avanza en milisegundos enteros no negativos, no en ${milliseconds}`);
      }
      offset += milliseconds;
    },
    reset() {
      offset = 0;
    },
  };
}
