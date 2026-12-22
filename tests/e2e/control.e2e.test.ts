import { writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runServe } from '../../src/cli/commands/serve.js';
import { createMemoryOutput, type MemoryOutput } from '../../src/cli/output.js';
import { ExitCode } from '../../src/cli/exit-codes.js';
import { loadValidDefinition } from '../helpers/fixtures.js';
import { createTempDir, type TempDir } from '../helpers/tmp-dir.js';

const ACP_TOKEN = 'token-sintetico-control';
const CONTROL_TOKEN = 'control-sintetico-e2e';
const VERSION = '2026-04-17';
const SESSION_TTL_SECONDS = 1800;

/** Negocio sintético en euros, sin IVA incluido, que exige aprobación siempre (approval_mode manual). */
async function writeManualShop(temp: TempDir): Promise<{ file: string; sku: string }> {
  const base = await loadValidDefinition();
  const products = base.products.map((product) => ({
    ...product,
    availability: 'https://schema.org/InStock',
    price: { amount: product.price.amount, currency: 'EUR' },
  }));
  const definition = {
    ...structuredClone(base),
    tax: { jurisdiction: 'ES', type: 'VAT', rate_percent: 21, prices_include_tax: false },
    checkout: { approval_mode: 'manual', idempotency: { header: 'Idempotency-Key' } },
    products,
  };
  const file = temp.resolve('definicion.json');
  await writeFile(file, JSON.stringify(definition), 'utf8');
  return { file, sku: products[0]!.sku };
}

describe('endpoint de control de punta a punta', () => {
  let temp: TempDir;
  let server: Server | undefined;
  let output: MemoryOutput;
  let origin: string;
  let sku: string;

  const acp = (method: string, path: string, body: unknown, key?: string, token = ACP_TOKEN) =>
    fetch(`${origin}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'api-version': VERSION,
        'content-type': 'application/json',
        ...(key === undefined ? {} : { 'idempotency-key': key }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const control = (path: string, body?: unknown, token = CONTROL_TOKEN) =>
    fetch(`${origin}${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const checkout = () => ({ line_items: [{ id: sku }], currency: 'EUR', capabilities: {} });

  beforeEach(async () => {
    temp = await createTempDir();
    output = createMemoryOutput();
    const shop = await writeManualShop(temp);
    sku = shop.sku;
    const started = await runServe(shop.file, { port: 0, onListening: (listening) => (server = listening) }, output, {
      B2A_ACP_TOKEN: ACP_TOKEN,
      B2A_CONTROL_TOKEN: CONTROL_TOKEN,
    });
    expect(started).toBe(ExitCode.Ok);
    origin = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    if (server !== undefined) {
      await new Promise<void>((resolve, reject) => server!.close((error) => (error ? reject(error) : resolve())));
      server = undefined;
    }
    await temp.cleanup();
  });

  it('concede la aprobación por el control y después la sesión se completa; el reintento del 400 original sigue siendo 400', async () => {
    await acp('POST', '/checkout_sessions', checkout(), 'k-create');
    const refused = await acp('POST', '/checkout_sessions/cs_1/complete', { payment_data: {} }, 'k-refused');

    const approved = await control('/_b2a/sessions/cs_1/approve');
    const completed = await acp('POST', '/checkout_sessions/cs_1/complete', { payment_data: {} }, 'k-done');
    const replayed = await acp('POST', '/checkout_sessions/cs_1/complete', { payment_data: {} }, 'k-refused');

    expect(refused.status).toBe(400);
    expect(approved.status).toBe(200);
    expect(completed.status).toBe(200);
    expect(await completed.json()).toMatchObject({ status: 'completed' });
    expect(replayed.status).toBe(400);
    expect(replayed.headers.get('idempotent-replayed')).toBe('true');
  });

  it('no concede nada con el token de ACP: el control exige su propio token', async () => {
    await acp('POST', '/checkout_sessions', checkout(), 'k-create');

    const response = await control('/_b2a/sessions/cs_1/approve', undefined, ACP_TOKEN);

    expect(response.status).toBe(401);
  });

  it('el reinicio borra las sesiones: la numeración vuelve a cs_1 y la anterior da 404', async () => {
    await acp('POST', '/checkout_sessions', checkout(), 'k-create');

    const reset = await control('/_b2a/reset');
    const gone = await acp('GET', '/checkout_sessions/cs_1', undefined);
    const again = await acp('POST', '/checkout_sessions', checkout(), 'k-create');

    expect(reset.status).toBe(200);
    expect(gone.status).toBe(404);
    expect(await again.json()).toMatchObject({ id: 'cs_1' });
  });

  it('avanzar el reloj caduca la sesión sin esperar el tiempo real', async () => {
    await acp('POST', '/checkout_sessions', checkout(), 'k-create');

    const advanced = await control('/_b2a/clock/advance', { seconds: SESSION_TTL_SECONDS });
    const retrieved = await acp('GET', '/checkout_sessions/cs_1', undefined);

    expect(advanced.status).toBe(200);
    expect(await retrieved.json()).toMatchObject({ status: 'expired' });
  });

  it('registra cada llamada de control en la salida de error, también la rechazada', async () => {
    await control('/_b2a/reset', undefined, 'mal');
    await control('/_b2a/reset');

    const lines = output.stderr.filter((line) => line.includes('control: POST /_b2a/reset'));
    expect(lines).toHaveLength(2);
  });
});
