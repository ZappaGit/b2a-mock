import { describe, expect, it } from 'vitest';
import { createDispatcher, type AcpRequest, type Route } from '../../../src/acp/dispatch.js';

const TOKEN = 'token-sintetico-de-prueba';
const VERSION = '2026-04-17';
const KEY = 'a1b2c3d4-0000-4000-8000-000000000001';

function baseHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { authorization: `Bearer ${TOKEN}`, 'api-version': VERSION, ...extra };
}

function post(path: string, body: unknown, extra: Record<string, string> = {}): AcpRequest {
  return {
    method: 'POST',
    path,
    headers: baseHeaders({ 'idempotency-key': KEY, 'content-type': 'application/json', ...extra }),
    body: JSON.stringify(body),
  };
}

function counterRoute(calls: { count: number; bodies: unknown[] }): Route {
  return {
    method: 'POST',
    pattern: '/checkout_sessions',
    handler: async ({ body }) => {
      calls.count += 1;
      calls.bodies.push(body);
      return { status: 201, body: { id: `cs_${calls.count}` } };
    },
  };
}

function dispatcherWith(routes: readonly Route[], now = () => 0) {
  return createDispatcher({ token: TOKEN, routes, now });
}

describe('despachador ACP: rutas y autenticación', () => {
  it('devuelve 404 con un error JSON para una ruta desconocida', async () => {
    const dispatch = dispatcherWith([]);

    const response = await dispatch({ method: 'GET', path: '/no_existe', headers: baseHeaders(), body: undefined });

    expect(response.status).toBe(404);
    expect(JSON.parse(response.body)).toMatchObject({ type: 'invalid_request', code: 'not_found' });
  });

  it('devuelve 405 con la cabecera Allow cuando la ruta existe con otro método', async () => {
    const calls = { count: 0, bodies: [] as unknown[] };
    const dispatch = dispatcherWith([counterRoute(calls)]);

    const response = await dispatch({ method: 'GET', path: '/checkout_sessions', headers: baseHeaders(), body: undefined });

    expect(response.status).toBe(405);
    expect(response.headers.allow).toBe('POST');
  });

  it('devuelve 401 sin cabecera Authorization', async () => {
    const dispatch = dispatcherWith([counterRoute({ count: 0, bodies: [] })]);

    const response = await dispatch({ method: 'POST', path: '/checkout_sessions', headers: {}, body: undefined });

    expect(response.status).toBe(401);
  });

  it('devuelve 401 con un token distinto, sin revelar cuál era el correcto', async () => {
    const dispatch = dispatcherWith([counterRoute({ count: 0, bodies: [] })]);

    const response = await dispatch({
      method: 'POST',
      path: '/checkout_sessions',
      headers: { ...baseHeaders(), authorization: 'Bearer otro-token' },
      body: undefined,
    });

    expect(response.status).toBe(401);
    expect(response.body).not.toContain(TOKEN);
  });
});

describe('despachador ACP: API-Version', () => {
  it('devuelve 400 missing_api_version sin la cabecera', async () => {
    const dispatch = dispatcherWith([counterRoute({ count: 0, bodies: [] })]);

    const response = await dispatch({
      method: 'POST',
      path: '/checkout_sessions',
      headers: { authorization: `Bearer ${TOKEN}`, 'idempotency-key': KEY },
      body: '{}',
    });

    expect(response.status).toBe(400);
    expect(JSON.parse(response.body)).toMatchObject({ code: 'missing_api_version' });
  });

  it('devuelve 400 unsupported_api_version y nombra la versión soportada', async () => {
    const dispatch = dispatcherWith([counterRoute({ count: 0, bodies: [] })]);

    const response = await dispatch({
      method: 'POST',
      path: '/checkout_sessions',
      headers: baseHeaders({ 'api-version': '2026-01-16', 'idempotency-key': KEY }),
      body: '{}',
    });

    expect(response.status).toBe(400);
    const error = JSON.parse(response.body) as { code: string; message: string };
    expect(error.code).toBe('unsupported_api_version');
    expect(error.message).toContain(VERSION);
  });
});

describe('despachador ACP: idempotencia y cuerpo', () => {
  it('rechaza un POST sin Idempotency-Key sin llamar al manejador', async () => {
    const calls = { count: 0, bodies: [] as unknown[] };
    const dispatch = dispatcherWith([counterRoute(calls)]);

    const response = await dispatch({
      method: 'POST',
      path: '/checkout_sessions',
      headers: baseHeaders(),
      body: '{}',
    });

    expect(response.status).toBe(400);
    expect(JSON.parse(response.body)).toMatchObject({ code: 'idempotency_key_required' });
    expect(calls.count).toBe(0);
  });

  it('rechaza una clave de más de 255 caracteres', async () => {
    const calls = { count: 0, bodies: [] as unknown[] };
    const dispatch = dispatcherWith([counterRoute(calls)]);

    const response = await dispatch(post('/checkout_sessions', {}, { 'idempotency-key': 'k'.repeat(256) }));

    expect(response.status).toBe(400);
    expect(calls.count).toBe(0);
  });

  it('devuelve 400 invalid_json y no llama al manejador si el cuerpo no es JSON', async () => {
    const calls = { count: 0, bodies: [] as unknown[] };
    const dispatch = dispatcherWith([counterRoute(calls)]);

    const response = await dispatch({
      method: 'POST',
      path: '/checkout_sessions',
      headers: baseHeaders({ 'idempotency-key': KEY }),
      body: '{"incompleto":',
    });

    expect(response.status).toBe(400);
    expect(JSON.parse(response.body)).toMatchObject({ code: 'invalid_json' });
    expect(calls.count).toBe(0);
  });

  it('ejecuta el manejador una vez y repite la respuesta con Idempotent-Replayed si llega el mismo cuerpo', async () => {
    const calls = { count: 0, bodies: [] as unknown[] };
    const dispatch = dispatcherWith([counterRoute(calls)]);

    const first = await dispatch(post('/checkout_sessions', { quantity: 1 }));
    const second = await dispatch(post('/checkout_sessions', { quantity: 1 }));

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body).toBe(first.body);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(calls.count).toBe(1);
  });

  it('responde 422 idempotency_conflict si la misma clave llega con otro cuerpo', async () => {
    const calls = { count: 0, bodies: [] as unknown[] };
    const dispatch = dispatcherWith([counterRoute(calls)]);
    await dispatch(post('/checkout_sessions', { quantity: 1 }));

    const response = await dispatch(post('/checkout_sessions', { quantity: 2 }));

    expect(response.status).toBe(422);
    expect(JSON.parse(response.body)).toMatchObject({ code: 'idempotency_conflict' });
    expect(calls.count).toBe(1);
  });

  it('responde 409 idempotency_in_flight con Retry-After mientras la primera petición sigue en curso', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const route: Route = {
      method: 'POST',
      pattern: '/checkout_sessions',
      handler: async () => {
        await gate;
        return { status: 201, body: { id: 'cs_1' } };
      },
    };
    const dispatch = dispatcherWith([route]);

    const pending = dispatch(post('/checkout_sessions', { quantity: 1 }));
    const concurrent = await dispatch(post('/checkout_sessions', { quantity: 1 }));
    release();
    const finished = await pending;

    expect(concurrent.status).toBe(409);
    expect(concurrent.headers['retry-after']).toBe('1');
    expect(JSON.parse(concurrent.body)).toMatchObject({ code: 'idempotency_in_flight' });
    expect(finished.status).toBe(201);
  });

  it('libera la clave si el manejador lanza un error, y el reintento se procesa de nuevo', async () => {
    let attempts = 0;
    const route: Route = {
      method: 'POST',
      pattern: '/checkout_sessions',
      handler: async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error('fallo simulado');
        }
        return { status: 201, body: { id: 'cs_2' } };
      },
    };
    const dispatch = dispatcherWith([route]);

    await expect(dispatch(post('/checkout_sessions', {}))).rejects.toThrow('fallo simulado');
    const retry = await dispatch(post('/checkout_sessions', {}));

    expect(retry.status).toBe(201);
    expect(attempts).toBe(2);
  });

  it('no exige Idempotency-Key en GET y no lo aplica a las peticiones de lectura', async () => {
    const route: Route = {
      method: 'GET',
      pattern: '/checkout_sessions/{id}',
      handler: async ({ params }) => ({ status: 200, body: { id: params.id } }),
    };
    const dispatch = dispatcherWith([route]);

    const response = await dispatch({
      method: 'GET',
      path: '/checkout_sessions/cs_9',
      headers: baseHeaders(),
      body: undefined,
    });

    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ id: 'cs_9' });
  });

  it('repite la cabecera Idempotency-Key en la respuesta y devuelve Request-Id si lo envió el cliente', async () => {
    const calls = { count: 0, bodies: [] as unknown[] };
    const dispatch = dispatcherWith([counterRoute(calls)]);

    const response = await dispatch(post('/checkout_sessions', {}, { 'request-id': 'req-1' }));

    expect(response.headers['idempotency-key']).toBe(KEY);
    expect(response.headers['request-id']).toBe('req-1');
  });
});
