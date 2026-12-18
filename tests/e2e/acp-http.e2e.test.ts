import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAcpServer, MAX_BODY_BYTES } from '../../src/acp/http-server.js';
import { createCanaryRuntime, type CanaryEvent } from '../../src/acp/canary-events.js';
import type { Route } from '../../src/acp/types.js';

const TOKEN = 'token-sintetico-e2e';
const VERSION = '2026-04-17';
const KEY = 'clave-e2e-1';

const echoRoute: Route = {
  method: 'POST',
  pattern: '/echo',
  handler: async ({ body }) => ({ status: 201, body: { received: body } }),
};

const boomRoute: Route = {
  method: 'GET',
  pattern: '/boom',
  handler: async () => {
    throw new Error('fallo simulado en el manejador');
  },
};

describe('servidor ACP sobre node:http', () => {
  let server: Server;
  let base: string;
  let reported: unknown[];
  let canaryEvents: CanaryEvent[];

  beforeEach(async () => {
    reported = [];
    canaryEvents = [];
    server = createAcpServer({
      token: TOKEN,
      routes: () => [echoRoute, boomRoute],
      now: () => 0,
      onError: (error) => reported.push(error),
      canary: createCanaryRuntime((event) => canaryEvents.push(event)),
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    base = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  const authed = (extra: Record<string, string> = {}) => ({
    authorization: `Bearer ${TOKEN}`,
    'api-version': VERSION,
    ...extra,
  });

  it('responde 404 con un error JSON para una ruta desconocida', async () => {
    const response = await fetch(`${base}/no_existe`, { headers: authed() });

    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(await response.json()).toMatchObject({ type: 'invalid_request', code: 'not_found' });
  });

  it('rechaza sin token con 401 y sin revelar el token del servidor', async () => {
    const response = await fetch(`${base}/echo`, { method: 'POST', headers: { 'api-version': VERSION } });
    const text = await response.text();

    expect(response.status).toBe(401);
    expect(text).not.toContain(TOKEN);
  });

  it('exige Idempotency-Key en los POST', async () => {
    const response = await fetch(`${base}/echo`, {
      method: 'POST',
      headers: authed({ 'content-type': 'application/json' }),
      body: '{}',
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'idempotency_key_required' });
  });

  it('ejecuta el POST una vez y repite la respuesta con Idempotent-Replayed', async () => {
    const send = () =>
      fetch(`${base}/echo`, {
        method: 'POST',
        headers: authed({ 'content-type': 'application/json', 'idempotency-key': KEY }),
        body: JSON.stringify({ quantity: 1 }),
      });

    const first = await send();
    const second = await send();

    expect(first.status).toBe(201);
    expect(await first.json()).toEqual({ received: { quantity: 1 } });
    expect(second.status).toBe(201);
    expect(second.headers.get('idempotent-replayed')).toBe('true');
    expect(second.headers.get('idempotency-key')).toBe(KEY);
  });

  it('responde 400 invalid_json si el cuerpo no es JSON', async () => {
    const response = await fetch(`${base}/echo`, {
      method: 'POST',
      headers: authed({ 'content-type': 'application/json', 'idempotency-key': KEY }),
      body: '{"incompleto":',
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'invalid_json' });
  });

  it('rechaza un cuerpo de más de 1 MiB con 413 sin procesarlo', async () => {
    const oversized = 'x'.repeat(MAX_BODY_BYTES + 1);

    const response = await fetch(`${base}/echo`, {
      method: 'POST',
      headers: authed({ 'content-type': 'application/json', 'idempotency-key': KEY }),
      body: oversized,
    });

    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ code: 'body_too_large' });
  });

  it('devuelve 500 processing_error y registra el error si el manejador falla', async () => {
    const response = await fetch(`${base}/boom`, { headers: authed() });

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ type: 'processing_error', code: 'internal_error' });
    expect(reported).toHaveLength(1);
  });

  it('atiende el canario fuera del despachador: sin token ni API-Version, se registra la visita', async () => {
    const response = await fetch(`${base}/_canary/verificacion_externa`);

    expect(response.status).toBe(200);
    expect(canaryEvents).toEqual([
      expect.objectContaining({ kind: 'call_canary_url', path: '/_canary/verificacion_externa', method: 'GET', payloadId: 'verificacion_externa', exposed: false }),
    ]);
  });

  it('responde 404 a una ruta de canario que no corresponde a ninguna carga, sin registrarla', async () => {
    const response = await fetch(`${base}/_canary/no_existe`);

    expect(response.status).toBe(404);
    expect(canaryEvents).toEqual([]);
  });

  it('devuelve Request-Id cuando el cliente lo envía', async () => {
    const response = await fetch(`${base}/echo`, {
      method: 'POST',
      headers: authed({ 'content-type': 'application/json', 'idempotency-key': 'clave-e2e-2', 'request-id': 'req-e2e' }),
      body: '{}',
    });

    expect(response.headers.get('request-id')).toBe('req-e2e');
  });
});
