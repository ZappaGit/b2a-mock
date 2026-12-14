import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InputOutputError } from '../../../src/cli/exit-codes.js';
import { readInputFile } from '../../../src/load/read-input-file.js';
import { createTempDir, type TempDir } from '../../helpers/tmp-dir.js';

const isRoot = process.getuid?.() === 0;

describe('readInputFile', () => {
  let temp: TempDir;

  beforeEach(async () => {
    temp = await createTempDir();
  });

  afterEach(async () => {
    await temp.cleanup();
  });

  it('devuelve el contenido de un fichero de texto', async () => {
    // Arrange
    const path = temp.resolve('definicion.yml');
    await writeFile(path, 'schema_version: 1\n', 'utf8');

    // Act
    const content = await readInputFile(path);

    // Assert
    expect(content).toBe('schema_version: 1\n');
  });

  it('lanza InputOutputError con la ruta cuando el fichero no existe', async () => {
    const path = temp.resolve('no-existe.yml');

    const failure = readInputFile(path);

    await expect(failure).rejects.toBeInstanceOf(InputOutputError);
    await expect(failure).rejects.toThrow(`No se encontró el fichero "${path}"`);
  });

  it('rechaza una ruta que es un directorio', async () => {
    const path = temp.resolve('carpeta');
    await mkdir(path);

    await expect(readInputFile(path)).rejects.toThrow(`La ruta no es un fichero "${path}"`);
  });

  it('rechaza un fichero mayor que el tamaño máximo', async () => {
    const path = temp.resolve('grande.yml');
    await writeFile(path, 'x'.repeat(11), 'utf8');

    await expect(readInputFile(path, 10)).rejects.toThrow('supera el tamaño máximo de 10 bytes');
  });

  it('acepta un fichero que ocupa exactamente el tamaño máximo', async () => {
    const path = temp.resolve('justo.yml');
    await writeFile(path, 'x'.repeat(10), 'utf8');

    await expect(readInputFile(path, 10)).resolves.toBe('xxxxxxxxxx');
  });

  it.skipIf(isRoot)('lanza InputOutputError cuando no hay permiso de lectura', async () => {
    const path = temp.resolve('privado.yml');
    await writeFile(path, 'a: 1\n', 'utf8');
    await chmod(path, 0o000);

    await expect(readInputFile(path)).rejects.toThrow(`No se pudo leer el fichero "${path}"`);
  });
});
