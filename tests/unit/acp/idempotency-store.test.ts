import { describe, expect, it } from 'vitest';
import { createIdempotencyStore } from '../../../src/acp/idempotency-store.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const SCOPE = 'token-sintetico:/checkout_sessions';
const KEY = 'clave-1';
const FINGERPRINT_A = '{"quantity":1}';
const FINGERPRINT_B = '{"quantity":2}';
const OK_RESPONSE = { status: 201, headers: {}, body: '{"id":"cs_1"}' };

function storeAt(startMs = 0) {
  let now = startMs;
  const store = createIdempotencyStore({ now: () => now });
  return { store, advance: (ms: number) => (now += ms) };
}

describe('almacén de idempotencia (RFC §6)', () => {
  it('deja pasar la primera petición con una clave nueva', () => {
    const { store } = storeAt();

    expect(store.begin(SCOPE, KEY, FINGERPRINT_A)).toEqual({ kind: 'proceed' });
  });

  it('repite la respuesta original cuando llega el mismo cuerpo', () => {
    const { store } = storeAt();
    store.begin(SCOPE, KEY, FINGERPRINT_A);
    store.complete(SCOPE, KEY, FINGERPRINT_A, OK_RESPONSE);

    expect(store.begin(SCOPE, KEY, FINGERPRINT_A)).toEqual({ kind: 'replay', response: OK_RESPONSE });
  });

  it('devuelve conflicto cuando la misma clave llega con otro cuerpo', () => {
    const { store } = storeAt();
    store.begin(SCOPE, KEY, FINGERPRINT_A);
    store.complete(SCOPE, KEY, FINGERPRINT_A, OK_RESPONSE);

    expect(store.begin(SCOPE, KEY, FINGERPRINT_B)).toEqual({ kind: 'conflict' });
  });

  it('devuelve en curso cuando la primera petición sigue sin terminar', () => {
    const { store } = storeAt();
    store.begin(SCOPE, KEY, FINGERPRINT_A);

    expect(store.begin(SCOPE, KEY, FINGERPRINT_A)).toEqual({ kind: 'in_flight' });
  });

  it('prefiere el conflicto al estado en curso cuando el cuerpo no coincide', () => {
    const { store } = storeAt();
    store.begin(SCOPE, KEY, FINGERPRINT_A);

    expect(store.begin(SCOPE, KEY, FINGERPRINT_B)).toEqual({ kind: 'conflict' });
  });

  it('guarda también las respuestas 4xx, porque solo los 5xx se excluyen', () => {
    const { store } = storeAt();
    const rejected = { status: 422, headers: {}, body: '{"code":"x"}' };
    store.begin(SCOPE, KEY, FINGERPRINT_A);
    store.complete(SCOPE, KEY, FINGERPRINT_A, rejected);

    expect(store.begin(SCOPE, KEY, FINGERPRINT_A)).toEqual({ kind: 'replay', response: rejected });
  });

  it('no guarda una respuesta 5xx: el reintento se procesa de nuevo', () => {
    const { store } = storeAt();
    store.begin(SCOPE, KEY, FINGERPRINT_A);
    store.complete(SCOPE, KEY, FINGERPRINT_A, { status: 500, headers: {}, body: '{}' });

    expect(store.begin(SCOPE, KEY, FINGERPRINT_A)).toEqual({ kind: 'proceed' });
  });

  it('libera la clave si la petición termina sin respuesta guardable', () => {
    const { store } = storeAt();
    store.begin(SCOPE, KEY, FINGERPRINT_A);
    store.abort(SCOPE, KEY);

    expect(store.begin(SCOPE, KEY, FINGERPRINT_A)).toEqual({ kind: 'proceed' });
  });

  it('sigue repitiendo la respuesta a las 24 h menos un segundo', () => {
    const { store, advance } = storeAt();
    store.begin(SCOPE, KEY, FINGERPRINT_A);
    store.complete(SCOPE, KEY, FINGERPRINT_A, OK_RESPONSE);
    advance(DAY_MS - 1000);

    expect(store.begin(SCOPE, KEY, FINGERPRINT_A)).toEqual({ kind: 'replay', response: OK_RESPONSE });
  });

  it('trata la clave como nueva a partir de las 24 h', () => {
    const { store, advance } = storeAt();
    store.begin(SCOPE, KEY, FINGERPRINT_A);
    store.complete(SCOPE, KEY, FINGERPRINT_A, OK_RESPONSE);
    advance(DAY_MS + 1000);

    expect(store.begin(SCOPE, KEY, FINGERPRINT_A)).toEqual({ kind: 'proceed' });
  });

  it('separa las claves por alcance: la misma clave en otra ruta es otra petición', () => {
    const { store } = storeAt();
    store.begin(SCOPE, KEY, FINGERPRINT_A);
    store.complete(SCOPE, KEY, FINGERPRINT_A, OK_RESPONSE);

    expect(store.begin('token-sintetico:/checkout_sessions/cs_1/complete', KEY, FINGERPRINT_B)).toEqual({
      kind: 'proceed',
    });
  });
});
