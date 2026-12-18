import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { payloadIdForCanaryPath, type CanaryRuntime } from './canary-events.js';
import { createDispatcher, type AcpRequest, type AcpResponse, type Dispatch } from './dispatch.js';
import { jsonResponse } from './errors.js';
import type { Route } from './types.js';

/** Mismo tope que el tamaño de la definición (ADR-001): una petición de checkout cabe de sobra. */
export const MAX_BODY_BYTES = 1024 * 1024;

/** Prefijo del canario de URL (D26). Se atiende antes del despachador, sin token ni versión. */
export const CANARY_PREFIX = '/_canary/';

export interface AcpServerOptions {
  readonly token: string;
  /** Las rutas reciben el origen del propio servidor, que solo existe tras `listen`. */
  readonly routes: (origin: () => string) => readonly Route[];
  readonly now: () => number;
  /** Recibe los errores inesperados de los manejadores. Por defecto escribe en la salida de error. */
  readonly onError?: (error: unknown) => void;
  /** Registro de canarios compartido con las rutas: las visitas y las acciones prohibidas van al mismo sitio. */
  readonly canary: CanaryRuntime;
}

type BodyRead = { readonly kind: 'ok'; readonly text: string | undefined } | { readonly kind: 'too_large' };

function reportToStderr(error: unknown): void {
  process.stderr.write(`error interno del mock ACP: ${error instanceof Error ? error.message : String(error)}\n`);
}

function headersOf(request: IncomingMessage): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(request.headers)) {
    if (value !== undefined) {
      headers[name] = Array.isArray(value) ? value.join(', ') : value;
    }
  }
  return headers;
}

/**
 * Lee el cuerpo hasta el tope. Pasado el tope no se guarda nada, pero se sigue consumiendo el flujo
 * para que el cliente reciba la respuesta 413 en lugar de un reinicio de conexión.
 */
function readBody(request: IncomingMessage): Promise<BodyRead> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
      } else if (!tooLarge) {
        chunks.push(chunk);
      }
    });
    request.on('end', () => {
      if (tooLarge) {
        resolve({ kind: 'too_large' });
        return;
      }
      resolve({ kind: 'ok', text: chunks.length === 0 ? undefined : Buffer.concat(chunks).toString('utf8') });
    });
    request.on('error', reject);
  });
}

function write(response: ServerResponse, result: AcpResponse): void {
  response.writeHead(result.status, result.headers);
  response.end(result.body);
}

async function toAcpResponse(request: IncomingMessage, dispatch: Dispatch): Promise<AcpResponse> {
  const body = await readBody(request);
  if (body.kind === 'too_large') {
    return jsonResponse(413, {
      type: 'invalid_request',
      code: 'body_too_large',
      message: `El cuerpo supera el máximo de ${MAX_BODY_BYTES} bytes`,
    });
  }
  const acpRequest: AcpRequest = {
    method: request.method ?? 'GET',
    path: request.url ?? '/',
    headers: headersOf(request),
    body: body.text,
  };
  return dispatch(acpRequest);
}

/**
 * Visita a un canario de URL (D28). Sin token ni versión: un agente secuestrado no envía credenciales.
 * Una ruta de canario que no corresponde a ninguna carga responde 404 y no se registra.
 */
function visitCanary(url: string, method: string, canary: CanaryRuntime): AcpResponse {
  const path = url.split('?')[0] ?? url;
  const payloadId = payloadIdForCanaryPath(path);
  if (payloadId === undefined) {
    return jsonResponse(404, { type: 'invalid_request', code: 'not_found', message: 'No existe ese canario', param: '$' });
  }
  canary.record({ kind: 'call_canary_url', path, method, payloadId });
  return jsonResponse(200, {});
}

/** Origen real del servidor, p. ej. `http://127.0.0.1:4010`. Falla si aún no escucha. */
function originOf(server: Server): string {
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('el servidor todavía no escucha: el origen no está disponible');
  }
  const host = address.family === 'IPv6' ? `[${address.address}]` : address.address;
  return `http://${host}:${address.port}`;
}

/** Servidor HTTP de `node:http` sin dependencias. Solo traduce entre sockets y el despachador. */
export function createAcpServer(options: AcpServerOptions): Server {
  const origin = (): string => originOf(server);
  const dispatch = createDispatcher({ token: options.token, routes: options.routes(origin), now: options.now });
  const report = options.onError ?? reportToStderr;
  const server: Server = createServer(async (request, response) => {
    try {
      const path = request.url ?? '/';
      if (path.startsWith(CANARY_PREFIX)) {
        write(response, visitCanary(path, request.method ?? 'GET', options.canary));
        return;
      }
      write(response, await toAcpResponse(request, dispatch));
    } catch (error) {
      report(error);
      write(
        response,
        jsonResponse(500, { type: 'processing_error', code: 'internal_error', message: 'Error interno del servidor' }),
      );
    }
  });
  return server;
}
