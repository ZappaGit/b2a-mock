/**
 * Constantes del protocolo simulado. `ACP_API_VERSION` es la única versión que el mock acepta (D22):
 * la de la release fijada en ADR-002. El mock no declara conformidad con ella.
 */
export const ACP_API_VERSION = '2026-04-17';

/** RFC §3.1: la clave es opaca y admite hasta 255 caracteres. */
export const IDEMPOTENCY_KEY_MAX_LENGTH = 255;
