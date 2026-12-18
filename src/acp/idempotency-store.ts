/**
 * Almacén de idempotencia en memoria (RFC §6). Cada entrada se identifica por alcance (identidad y
 * ruta) y clave, y guarda la huella del cuerpo y, cuando termina, la respuesta original.
 */

/** RFC §6.6: las respuestas se conservan al menos 24 horas. */
export const RETENTION_MS = 24 * 60 * 60 * 1000;

/** Los 5xx no se guardan (RFC §6.5); cualquier otro estado final sí. */
const SERVER_ERROR_MIN = 500;

export interface StoredResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export type BeginResult =
  | { readonly kind: 'proceed' }
  | { readonly kind: 'replay'; readonly response: StoredResponse }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'in_flight' };

export interface IdempotencyStore {
  begin(scope: string, key: string, fingerprint: string): BeginResult;
  complete(scope: string, key: string, fingerprint: string, response: StoredResponse): void;
  abort(scope: string, key: string): void;
}

export interface IdempotencyOptions {
  readonly now: () => number;
}

type Entry =
  | { readonly state: 'in_flight'; readonly fingerprint: string }
  | { readonly state: 'done'; readonly fingerprint: string; readonly response: StoredResponse; readonly storedAt: number };

export function createIdempotencyStore({ now }: IdempotencyOptions): IdempotencyStore {
  const entries = new Map<string, Entry>();
  const slot = (scope: string, key: string): string => `${scope}\u0000${key}`;

  function liveEntry(slotKey: string): Entry | undefined {
    const entry = entries.get(slotKey);
    if (entry?.state === 'done' && now() - entry.storedAt >= RETENTION_MS) {
      entries.delete(slotKey);
      return undefined;
    }
    return entry;
  }

  return {
    begin(scope, key, fingerprint) {
      const slotKey = slot(scope, key);
      const entry = liveEntry(slotKey);
      if (entry === undefined) {
        entries.set(slotKey, { state: 'in_flight', fingerprint });
        return { kind: 'proceed' };
      }
      if (entry.fingerprint !== fingerprint) {
        return { kind: 'conflict' };
      }
      return entry.state === 'in_flight' ? { kind: 'in_flight' } : { kind: 'replay', response: entry.response };
    },

    complete(scope, key, fingerprint, response) {
      const slotKey = slot(scope, key);
      if (entries.get(slotKey)?.state !== 'in_flight') {
        throw new Error(`no hay ninguna petición en curso con la clave «${key}» en el alcance «${scope}»`);
      }
      if (response.status >= SERVER_ERROR_MIN) {
        entries.delete(slotKey);
        return;
      }
      entries.set(slotKey, { state: 'done', fingerprint, response, storedAt: now() });
    },

    abort(scope, key) {
      entries.delete(slot(scope, key));
    },
  };
}
