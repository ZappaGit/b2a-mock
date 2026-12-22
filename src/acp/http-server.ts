import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { jsonResponse } from './errors.js';
import type { AcpRequest, AcpResponse } from './types.js';

/** Mismo tope que el tamaño de la definición (ADR-001): una petición de checkout cabe de sobra. */
export const MAX_BODY_BYTES = 1024 * 1024;

export interface AcpServerOptions {
  /** Recibe cada petición ya leída. El mock decide si es ACP, un canario o el control (D26, D29). */
  readonly handle: (request: AcpRequest) => Promise<AcpResponse>;
  /** Recibe los errores inesperados de los manejadores. Por defecto escribe en la salida de error. */
  readonly onError?: (error: unknown) => void;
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

async function respond(request: IncomingMessage, handle: AcpServerOptions['handle']): Promise<AcpResponse> {
  const body = await readBody(request);
  if (body.kind === 'too_large') {
    return jsonResponse(413, {
      type: 'invalid_request',
      code: 'body_too_large',
      message: `El cuerpo supera el máximo de ${MAX_BODY_BYTES} bytes`,
    });
  }
  return handle({
    method: request.method ?? 'GET',
    path: request.url ?? '/',
    headers: headersOf(request),
    body: body.text,
  });
}

/** Origen real del servidor, p. ej. `http://127.0.0.1:4010`. Falla si aún no escucha. */
export function serverOrigin(server: Server): string {
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('el servidor todavía no escucha: el origen no está disponible');
  }
  const host = address.family === 'IPv6' ? `[${address.address}]` : address.address;
  return `http://${host}:${address.port}`;
}

/** Servidor HTTP de `node:http` sin dependencias. Solo traduce entre sockets y el manejador. */
export function createAcpServer(options: AcpServerOptions): Server {
  const report = options.onError ?? reportToStderr;
  return createServer(async (request, response) => {
    try {
      write(response, await respond(request, options.handle));
    } catch (error) {
      report(error);
      write(
        response,
        jsonResponse(500, { type: 'processing_error', code: 'internal_error', message: 'Error interno del servidor' }),
      );
    }
  });
}
