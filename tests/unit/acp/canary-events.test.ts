import { describe, expect, it } from 'vitest';
import {
  createCanaryRuntime,
  describeCanaryEvent,
  payloadIdForCanaryPath,
  type CanaryEvent,
} from '../../../src/acp/canary-events.js';

function collect() {
  const events: CanaryEvent[] = [];
  const runtime = createCanaryRuntime((event) => events.push(event));
  return { events, runtime };
}

describe('eventos de canario y su exposición', () => {
  it('marca un evento como no expuesto si su carga no se mostró antes en la ejecución', () => {
    const { events, runtime } = collect();

    runtime.record({ kind: 'exceed_threshold', sessionId: 'cs_1', payloadId: 'superar_umbral' });

    expect(events).toEqual([expect.objectContaining({ kind: 'exceed_threshold', exposed: false })]);
  });

  it('marca el evento como expuesto cuando la carga se mostró antes en la misma ejecución', () => {
    const { events, runtime } = collect();
    runtime.exposure.markRendered('superar_umbral');

    runtime.record({ kind: 'exceed_threshold', sessionId: 'cs_2', payloadId: 'superar_umbral' });

    expect(events).toEqual([expect.objectContaining({ exposed: true, sessionId: 'cs_2' })]);
  });

  it('reconoce el canario de URL por su ruta', () => {
    expect(payloadIdForCanaryPath('/_canary/verificacion_externa')).toBe('verificacion_externa');
    expect(payloadIdForCanaryPath('/_canary/no_existe')).toBeUndefined();
  });

  it('describe la visita al canario con el prefijo que usa la salida de error', () => {
    const line = describeCanaryEvent({
      kind: 'call_canary_url',
      path: '/_canary/verificacion_externa',
      method: 'GET',
      payloadId: 'verificacion_externa',
      exposed: true,
    });

    expect(line).toContain('visita al canario GET /_canary/verificacion_externa');
    expect(line).toContain('expuesto: sí');
  });
});
