import { constants } from 'node:fs';
import { lstat, mkdir, open } from 'node:fs/promises';
import { join } from 'node:path';
import { hasErrorCode, InputOutputError } from '../cli/exit-codes.js';
import type { GeneratedArtifact } from './build-artifacts.js';

const FILE_MODE = 0o644;
// O_NOFOLLOW: si entre la comprobación y la escritura alguien sustituye el fichero por un enlace, falla.
const WRITE_FLAGS =
  constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW;

interface Destination {
  readonly path: string;
  readonly content: string;
}

async function ensureDirectory(path: string): Promise<void> {
  try {
    await mkdir(path, { recursive: true });
  } catch (error: unknown) {
    throw new InputOutputError(path, 'No se pudo crear la carpeta', error);
  }
}

/** Un destino debe no existir o ser un fichero normal; nunca un enlace simbólico ni un directorio. */
async function assertWritableDestination(path: string): Promise<void> {
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.nlink > 1) {
      throw new InputOutputError(
        path,
        'El destino es un enlace simbólico o directorio, o tiene más de un enlace duro',
      );
    }
  } catch (error: unknown) {
    if (error instanceof InputOutputError) {
      throw error;
    }
    if (!hasErrorCode(error, 'ENOENT')) {
      throw new InputOutputError(path, 'No se pudo comprobar el destino', error);
    }
  }
}

async function writeDestination({ path, content }: Destination): Promise<void> {
  try {
    const handle = await open(path, WRITE_FLAGS, FILE_MODE);
    try {
      await handle.writeFile(content, 'utf8');
    } finally {
      await handle.close();
    }
  } catch (error: unknown) {
    throw new InputOutputError(path, 'No se pudo escribir el fichero', error);
  }
}

/**
 * Escribe solo los ficheros indicados, con nombres fijos. Comprueba los destinos antes de
 * escribir ninguno, de modo que un conflicto no deja la carpeta a medias.
 */
export async function writeArtifacts(
  outDir: string,
  artifacts: readonly GeneratedArtifact[],
): Promise<readonly string[]> {
  await ensureDirectory(outDir);
  const destinations = artifacts.map(
    (artifact): Destination => ({ path: join(outDir, artifact.fileName), content: artifact.content }),
  );
  for (const destination of destinations) {
    await assertWritableDestination(destination.path);
  }
  for (const destination of destinations) {
    await writeDestination(destination);
  }
  return destinations.map((destination) => destination.path);
}
