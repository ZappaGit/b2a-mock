import type { ArtifactBundle } from '../../src/audit/types.js';
import { ARTIFACT_FILE_NAME_LIST, type ArtifactFileName } from '../../src/build/artifact-names.js';
import { readExpected } from './fixtures.js';

/** Conjunto de ficheros esperados (escritos a mano) del fixture `tienda-minima`. */
export async function goldenBundle(): Promise<ArtifactBundle> {
  const entries = await Promise.all(
    ARTIFACT_FILE_NAME_LIST.map(async (name) => [name, await readExpected(name)] as const),
  );
  return { files: Object.fromEntries(entries) };
}

export function withFile(bundle: ArtifactBundle, name: ArtifactFileName, content: string): ArtifactBundle {
  return { files: { ...bundle.files, [name]: content } };
}

export function withoutFile(bundle: ArtifactBundle, name: ArtifactFileName): ArtifactBundle {
  const remaining = Object.entries(bundle.files).filter(([fileName]) => fileName !== name);
  return { files: Object.fromEntries(remaining) };
}

/** Sustituye texto de un fichero y falla si no aparece, para que una prueba nunca sea un no-op. */
export function replaceInFile(
  bundle: ArtifactBundle,
  name: ArtifactFileName,
  search: string,
  replacement: string,
  options: { readonly all?: boolean } = {},
): ArtifactBundle {
  const text = bundle.files[name];
  if (text === undefined) {
    throw new Error(`el fichero ${name} no existe en el conjunto`);
  }
  if (!text.includes(search)) {
    throw new Error(`«${search}» no aparece en ${name}`);
  }
  const next = options.all === true ? text.replaceAll(search, replacement) : text.replace(search, replacement);
  return withFile(bundle, name, next);
}
