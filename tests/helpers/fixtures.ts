import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { validateDefinitionFile } from '../../src/load/validate-definition.js';
import type { Definition } from '../../src/schema/definition.js';

const FIXTURES_ROOT = join(import.meta.dirname, '../../fixtures');
const EXPECTED_STORE = 'tienda-minima';

export function fixturePath(...segments: string[]): string {
  return join(FIXTURES_ROOT, ...segments);
}

/** Carga y valida el fixture válido; falla de forma explícita si no produce una definición. */
export async function loadValidDefinition(): Promise<Definition> {
  const result = await validateDefinitionFile(fixturePath('valid', 'tienda-minima.yml'));
  if (result.definition === undefined) {
    throw new Error('el fixture válido no produjo una definición');
  }
  return result.definition;
}

/** Contenido esperado de un fichero generado, redactado a mano en fixtures/expected. */
export function readExpected(fileName: string): Promise<string> {
  return readFile(fixturePath('expected', EXPECTED_STORE, fileName), 'utf8');
}
