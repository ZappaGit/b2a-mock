import type { AcpResponse } from './types.js';

/**
 * Respuestas JSON del protocolo. El cuerpo sigue el esquema `Error` de la OpenAPI fijada: `type`,
 * `code` y `message`, sin campos extra (`additionalProperties: false`).
 */
export function jsonResponse(
  status: number,
  body: unknown,
  headers: Readonly<Record<string, string>> = {},
): AcpResponse {
  return {
    status,
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  };
}

export function acpError(
  status: number,
  code: string,
  message: string,
  headers: Readonly<Record<string, string>> = {},
): AcpResponse {
  return jsonResponse(status, { type: 'invalid_request', code, message }, headers);
}
