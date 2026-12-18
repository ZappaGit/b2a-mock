import { createHash, timingSafeEqual } from 'node:crypto';
import { canonicalJson } from './canonical-json.js';
import { acpError, jsonResponse } from './errors.js';
import { createIdempotencyStore, type IdempotencyStore } from './idempotency-store.js';
import { ACP_API_VERSION, IDEMPOTENCY_KEY_MAX_LENGTH } from './protocol.js';
import { matchRoute, type RouteMatch } from './route-match.js';
import type { AcpRequest, AcpResponse, Route } from './types.js';

export type { AcpRequest, AcpResponse, Route, RouteContext, RouteResult } from './types.js';

export interface DispatcherOptions {
  /** Token sintético de la fase 2; en producción vendrá de la variable de entorno que lee la CLI. */
  readonly token: string;
  readonly routes: readonly Route[];
  readonly now: () => number;
  readonly store?: IdempotencyStore;
}

export type Dispatch = (request: AcpRequest) => Promise<AcpResponse>;

interface Context {
  readonly routes: readonly Route[];
  readonly tokenDigest: Buffer;
  readonly store: IdempotencyStore;
}

type ParsedBody = { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly response: AcpResponse };

type IdempotencyKey = { readonly ok: true; readonly key: string } | { readonly ok: false; readonly response: AcpResponse };

type MatchedRoute = Extract<RouteMatch, { kind: 'found' }>;

const BEARER = /^Bearer (.+)$/;
const RETRY_AFTER_SECONDS = '1';

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/** Compara resúmenes de longitud fija: el tiempo no depende de cuánto coincide el token. */
function isAuthorized(authorization: string | undefined, tokenDigest: Buffer): boolean {
  const token = BEARER.exec(authorization ?? '')?.[1];
  return token !== undefined && timingSafeEqual(digest(token), tokenDigest);
}

function versionProblem(headers: AcpRequest['headers']): AcpResponse | undefined {
  const version = headers['api-version'];
  const supported = `Versiones soportadas: ${ACP_API_VERSION}`;
  if (version === undefined) {
    return acpError(400, 'missing_api_version', `Falta la cabecera API-Version. ${supported}`);
  }
  return version === ACP_API_VERSION
    ? undefined
    : acpError(400, 'unsupported_api_version', `La versión «${version}» no está soportada. ${supported}`);
}

/** Un cuerpo ausente se trata como `null`, que es distinto de un objeto vacío (RFC §6.2). */
function parseBody(text: string | undefined): ParsedBody {
  if (text === undefined || text === '') {
    return { ok: true, value: null };
  }
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, response: acpError(400, 'invalid_json', 'El cuerpo de la petición no es JSON válido') };
  }
}

function checkKey(key: string | undefined): IdempotencyKey {
  if (key === undefined) {
    return {
      ok: false,
      response: acpError(400, 'idempotency_key_required', 'La cabecera Idempotency-Key es obligatoria en todos los POST'),
    };
  }
  if (key.length === 0 || key.length > IDEMPOTENCY_KEY_MAX_LENGTH) {
    return {
      ok: false,
      response: acpError(400, 'invalid_request', `Idempotency-Key debe tener entre 1 y ${IDEMPOTENCY_KEY_MAX_LENGTH} caracteres`),
    };
  }
  return { ok: true, key };
}

/** Ejecuta el manejador. Si lanza, libera la clave para que el reintento se procese de nuevo y propaga el error. */
async function execute(
  route: Route,
  match: MatchedRoute,
  body: unknown,
  pending: { readonly scope: string; readonly key: string; readonly fingerprint: string },
  store: IdempotencyStore,
): Promise<AcpResponse> {
  try {
    const result = await route.handler({ params: match.params, body });
    const response = jsonResponse(result.status, result.body, { 'idempotency-key': pending.key });
    store.complete(pending.scope, pending.key, pending.fingerprint, response);
    return response;
  } catch (error) {
    store.abort(pending.scope, pending.key);
    throw error;
  }
}

async function handlePost(match: MatchedRoute, request: AcpRequest, body: unknown, context: Context): Promise<AcpResponse> {
  const checked = checkKey(request.headers['idempotency-key']);
  if (!checked.ok) {
    return checked.response;
  }
  const scope = `${context.tokenDigest.toString('hex')}:${request.path}`;
  const fingerprint = canonicalJson(body);
  const begun = context.store.begin(scope, checked.key, fingerprint);
  switch (begun.kind) {
    case 'replay':
      return { ...begun.response, headers: { ...begun.response.headers, 'idempotent-replayed': 'true' } };
    case 'conflict':
      return acpError(422, 'idempotency_conflict', 'La clave ya se usó con otro cuerpo de petición');
    case 'in_flight':
      return acpError(409, 'idempotency_in_flight', 'Una petición con esta clave sigue en curso', {
        'retry-after': RETRY_AFTER_SECONDS,
      });
    case 'proceed':
      return execute(match.route, match, body, { scope, key: checked.key, fingerprint }, context.store);
  }
}

async function respond(request: AcpRequest, context: Context): Promise<AcpResponse> {
  const match = matchRoute(context.routes, request.method, request.path);
  if (match.kind === 'not_found') {
    return acpError(404, 'not_found', 'No existe ninguna ruta para esta petición');
  }
  if (match.kind === 'method_not_allowed') {
    return acpError(405, 'method_not_allowed', 'Método no permitido en esta ruta', { allow: match.allow.join(', ') });
  }
  if (!isAuthorized(request.headers.authorization, context.tokenDigest)) {
    return acpError(401, 'unauthorized', 'Falta un token válido en la cabecera Authorization');
  }
  const versionError = versionProblem(request.headers);
  if (versionError !== undefined) {
    return versionError;
  }
  const parsed = parseBody(request.body);
  if (!parsed.ok) {
    return parsed.response;
  }
  if (request.method === 'POST') {
    return handlePost(match, request, parsed.value, context);
  }
  const result = await match.route.handler({ params: match.params, body: parsed.value });
  return jsonResponse(result.status, result.body);
}

export function createDispatcher(options: DispatcherOptions): Dispatch {
  const context: Context = {
    routes: options.routes,
    tokenDigest: digest(options.token),
    store: options.store ?? createIdempotencyStore({ now: options.now }),
  };
  return async (request) => {
    const response = await respond(request, context);
    const requestId = request.headers['request-id'];
    return requestId === undefined
      ? response
      : { ...response, headers: { ...response.headers, 'request-id': requestId } };
  };
}
