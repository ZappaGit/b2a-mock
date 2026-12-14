import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { ARTIFACT_FILE_NAME_LIST } from '../build/artifact-names.js';
import { hasErrorCode, InputOutputError } from '../cli/exit-codes.js';
import { MAX_INPUT_BYTES, readInputFile } from '../load/read-input-file.js';
import type { ArtifactBundle } from './types.js';

async function assertDirectory(directory: string): Promise<void> {
  try {
    const info = await stat(directory);
    if (!info.isDirectory()) {
      throw new InputOutputError(directory, 'La ruta no es una carpeta');
    }
  } catch (error: unknown) {
    if (error instanceof InputOutputError) {
      throw error;
    }
    const description = hasErrorCode(error, 'ENOENT')
      ? 'No se encontró la carpeta'
      : 'No se pudo leer la carpeta';
    throw new InputOutputError(directory, description, error);
  }
}

/** Un fichero ausente no es un error de IO: hará fallar el punto del audit que lo necesite. */
async function readIfPresent(path: string, maxBytes: number): Promise<string | undefined> {
  try {
    return await readInputFile(path, maxBytes);
  } catch (error: unknown) {
    if (error instanceof InputOutputError && hasErrorCode(error.cause, 'ENOENT')) {
      return undefined;
    }
    throw error;
  }
}

/** Lee solo los cuatro ficheros generados; cualquier otro fichero de la carpeta se ignora. */
export async function readArtifacts(
  directory: string,
  maxBytes = MAX_INPUT_BYTES,
): Promise<ArtifactBundle> {
  await assertDirectory(directory);
  const entries = await Promise.all(
    ARTIFACT_FILE_NAME_LIST.map(
      async (name) => [name, await readIfPresent(join(directory, name), maxBytes)] as const,
    ),
  );
  const present = entries.filter(([, content]) => content !== undefined);
  return { files: Object.fromEntries(present) };
}
