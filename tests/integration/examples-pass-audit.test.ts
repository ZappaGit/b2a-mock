import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_POINTS } from '../../src/audit/default-points.js';
import { evaluatePoint } from '../../src/audit/evaluate.js';
import type { ArtifactBundle } from '../../src/audit/types.js';
import { buildArtifacts } from '../../src/build/build-artifacts.js';
import { validateDefinitionFile } from '../../src/load/validate-definition.js';
import type { Definition } from '../../src/schema/definition.js';

/**
 * Los ejemplos de `examples/` son casos de uso para personas, no fixtures de prueba. Esta prueba los
 * mantiene vivos: si cambia una regla del esquema o de la auditoría y un ejemplo deja de cumplirla,
 * falla aquí y no en la documentación. Se audita con los puntos por defecto, sin la sección `audit`.
 */
const EXAMPLES_ROOT = join(import.meta.dirname, '../../examples');
const DEFINITION_FILE = 'definicion.yml';

async function findExampleDefinitions(): Promise<readonly string[]> {
  const entries = await readdir(EXAMPLES_ROOT, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(EXAMPLES_ROOT, entry.name, DEFINITION_FILE))
    .sort();
}

function bundleOf(definition: Definition): ArtifactBundle {
  const entries = buildArtifacts(definition).map((artifact) => [artifact.fileName, artifact.content] as const);
  return { files: Object.fromEntries(entries) };
}

const exampleDefinitions = await findExampleDefinitions();

describe('ejemplos de examples/', () => {
  it('hay al menos un ejemplo con su definicion.yml', () => {
    expect(exampleDefinitions).not.toEqual([]);
  });

  describe.each(exampleDefinitions)('%s', (definitionPath) => {
    it('es una definición válida y sin avisos de validación', async () => {
      const validation = await validateDefinitionFile(definitionPath);

      expect(validation.issues).toEqual([]);
      expect(validation.warnings).toEqual([]);
      expect(validation.definition).toBeDefined();
    });

    it('genera ficheros que el audit por defecto no marca como fallo ni como aviso', async () => {
      const validation = await validateDefinitionFile(definitionPath);
      if (validation.definition === undefined) {
        throw new Error('una definición sin errores debe devolver la definición');
      }

      const bundle = bundleOf(validation.definition);
      const notPassing = DEFAULT_POINTS.map((point) => evaluatePoint(point, bundle))
        .filter((result) => result.status === 'fail' || result.status === 'warn')
        .map((result) => `${result.id}: ${result.problems.join('; ')}`);

      expect(notPassing).toEqual([]);
    });
  });
});
