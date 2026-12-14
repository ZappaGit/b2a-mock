import { describe, expect, it } from 'vitest';
import { buildArtifacts } from '../../../src/build/build-artifacts.js';
import { loadValidDefinition, readExpected } from '../../helpers/fixtures.js';

const definition = await loadValidDefinition();

describe('buildArtifacts', () => {
  it('devuelve los cuatro ficheros con sus nombres fijos y en orden estable', () => {
    const names = buildArtifacts(definition).map((artifact) => artifact.fileName);

    expect(names).toEqual(['structured-data.jsonld', 'llms.txt', 'robots.txt', 'sitemap.xml']);
  });

  it('el contenido de cada fichero coincide con el esperado escrito a mano', async () => {
    for (const artifact of buildArtifacts(definition)) {
      expect(artifact.content, artifact.fileName).toBe(await readExpected(artifact.fileName));
    }
  });

  it('produce exactamente el mismo resultado en dos ejecuciones', () => {
    expect(buildArtifacts(definition)).toEqual(buildArtifacts(definition));
  });

  it('no modifica la definición de entrada', () => {
    const before = structuredClone(definition);

    buildArtifacts(definition);

    expect(definition).toEqual(before);
  });
});
