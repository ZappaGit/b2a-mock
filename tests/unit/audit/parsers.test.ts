import { describe, expect, it } from 'vitest';
import { loadJsonLd, parseLlmsTxt } from '../../../src/audit/checks/artifacts.js';
import type { ArtifactBundle } from '../../../src/audit/types.js';

const MAX_PARSE_MILLISECONDS = 250;
const HOSTILE_REPETITIONS = 20_000;

const bundleWithJsonLd = (text: string): ArtifactBundle => ({ files: { 'structured-data.jsonld': text } });

describe('parseLlmsTxt', () => {
  it('extrae la URL de un enlace con corchetes anidados en el texto', () => {
    const document = parseLlmsTxt('## Sección\n- [a [b]](https://x.example.com/p): nota\n');

    expect(document.urls).toEqual(['https://x.example.com/p']);
  });

  it('analiza en tiempo lineal una línea hostil con miles de «](http://»', () => {
    const hostile = `## Sección\n- [a${'](http://'.repeat(HOSTILE_REPETITIONS)}\n`;

    const start = performance.now();
    parseLlmsTxt(hostile);

    expect(performance.now() - start).toBeLessThan(MAX_PARSE_MILLISECONDS);
  });
});

describe('loadJsonLd', () => {
  it('acepta @graph escrito como un único objeto', () => {
    const loaded = loadJsonLd(bundleWithJsonLd('{"@context":"https://schema.org","@graph":{"@type":"Product"}}'));

    expect(loaded.ok && loaded.nodes.map((node) => node['@type'])).toEqual(['Product']);
  });

  it('acepta un array de nodos en la raíz', () => {
    const loaded = loadJsonLd(bundleWithJsonLd('[{"@type":"Product"},{"@type":"Offer"}]'));

    expect(loaded.ok && loaded.nodes.map((node) => node['@type'])).toEqual(['Product', 'Offer']);
  });

  it('informa de un JSON inválido sin repetir fragmentos de su contenido', () => {
    const loaded = loadJsonLd(bundleWithJsonLd('API_TOKEN=secreto-que-no-debe-salir'));

    expect(loaded.ok).toBe(false);
    const message = loaded.ok ? '' : loaded.outcome.message;
    expect(message).toContain('no es JSON válido');
    expect(message).not.toContain('API_TOKEN');
  });
});
