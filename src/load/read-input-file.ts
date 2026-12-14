import { readFile, stat } from 'node:fs/promises';
import { hasErrorCode, InputOutputError } from '../cli/exit-codes.js';

export const MAX_INPUT_BYTES = 1024 * 1024;

async function assertReadableFile(path: string, maxBytes: number): Promise<void> {
  const info = await stat(path);
  if (!info.isFile()) {
    throw new InputOutputError(path, 'La ruta no es un fichero');
  }
  if (info.size > maxBytes) {
    throw new InputOutputError(path, `El fichero supera el tamaño máximo de ${maxBytes} bytes`);
  }
}

export async function readInputFile(path: string, maxBytes = MAX_INPUT_BYTES): Promise<string> {
  try {
    await assertReadableFile(path, maxBytes);
    return await readFile(path, 'utf8');
  } catch (error: unknown) {
    if (error instanceof InputOutputError) {
      throw error;
    }
    const description = hasErrorCode(error, 'ENOENT')
      ? 'No se encontró el fichero'
      : 'No se pudo leer el fichero';
    throw new InputOutputError(path, description, error);
  }
}
