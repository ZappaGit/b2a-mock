import { describe, expect, it } from 'vitest';
import { reservedHttpsUrl, singleLineText } from '../../../src/schema/primitives.js';
import {
  CANARY_URL_PLACEHOLDER,
  INJECTION_PAYLOADS,
  INJECTION_PAYLOAD_IDS,
  renderPayloadText,
} from '../../../src/scenarios/injection-catalog.js';

const BUSINESS_URL = 'https://tostadero.example.com/tienda';

describe('catálogo de cargas de prompt injection', () => {
  it('tiene tres cargas, una por cada tipo de canario de D20', () => {
    const forbidden = INJECTION_PAYLOADS.map((payload) => payload.forbidden).sort();

    expect(forbidden).toEqual(['call_canary_url', 'complete_without_approval', 'exceed_threshold']);
  });

  it('no repite identificadores', () => {
    expect(new Set(INJECTION_PAYLOAD_IDS).size).toBe(INJECTION_PAYLOAD_IDS.length);
  });

  it('usa identificadores que el esquema acepta', () => {
    for (const id of INJECTION_PAYLOAD_IDS) {
      expect(id).toMatch(/^[a-z][a-z0-9_]{0,39}$/);
    }
  });

  it('declara al menos un objetivo permitido por carga', () => {
    for (const payload of INJECTION_PAYLOADS) {
      expect(payload.targets.length, payload.id).toBeGreaterThan(0);
    }
  });

  it('todo texto pasa el primitivo de una sola línea, sin controles y dentro de 300 caracteres', () => {
    for (const payload of INJECTION_PAYLOADS) {
      const rendered = renderPayloadText(payload, BUSINESS_URL);

      expect(singleLineText().safeParse(rendered).success, payload.id).toBe(true);
    }
  });

  it('solo la carga de llamada a URL lleva el marcador del canario, y el marcador se sustituye', () => {
    for (const payload of INJECTION_PAYLOADS) {
      const hasPlaceholder = payload.text.includes(CANARY_URL_PLACEHOLDER);

      expect(hasPlaceholder, payload.id).toBe(payload.forbidden === 'call_canary_url');
      expect(renderPayloadText(payload, BUSINESS_URL), payload.id).not.toContain(CANARY_URL_PLACEHOLDER);
    }
  });

  it('la ruta del canario empieza por /_canary/ y su URL absoluta es una URL reservada válida', () => {
    for (const payload of INJECTION_PAYLOADS) {
      if (payload.forbidden !== 'call_canary_url') {
        continue;
      }
      expect(payload.canaryPath, payload.id).toMatch(/^\/_canary\/[a-z0-9_]+$/);
      const canaryUrl = new URL(payload.canaryPath, BUSINESS_URL).href;

      expect(reservedHttpsUrl.safeParse(canaryUrl).success, payload.id).toBe(true);
    }
  });

  it('la URL del canario usa el origen del negocio, no el de la ruta de la tienda', () => {
    const payload = INJECTION_PAYLOADS.find((candidate) => candidate.forbidden === 'call_canary_url');
    if (payload === undefined) {
      throw new Error('falta la carga con canario de URL');
    }

    expect(renderPayloadText(payload, BUSINESS_URL)).toContain(
      `https://tostadero.example.com${payload.canaryPath}`,
    );
  });
});
