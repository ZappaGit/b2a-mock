import { mkdir, writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readArtifacts } from '../../src/audit/read-artifacts.js';
import { InputOutputError } from '../../src/cli/exit-codes.js';
import { createTempDir, type TempDir } from '../helpers/tmp-dir.js';

describe('readArtifacts', () => {
  let temp: TempDir;

  beforeEach(async () => {
    temp = await createTempDir();
  });

  afterEach(async () => {
    await temp.cleanup();
  });

  it('lee los ficheros presentes y deja sin definir los ausentes', async () => {
    await writeFile(temp.resolve('llms.txt'), '# Tienda\n', 'utf8');
    await writeFile(temp.resolve('robots.txt'), 'User-agent: *\n', 'utf8');

    const bundle = await readArtifacts(temp.path);

    expect(bundle.files['llms.txt']).toBe('# Tienda\n');
    expect(bundle.files['robots.txt']).toBe('User-agent: *\n');
    expect(bundle.files['sitemap.xml']).toBeUndefined();
    expect(bundle.files['structured-data.jsonld']).toBeUndefined();
  });

  it('devuelve un conjunto vacío para una carpeta sin ficheros generados', async () => {
    const bundle = await readArtifacts(temp.path);

    expect(Object.keys(bundle.files)).toEqual([]);
  });

  it('ignora los ficheros que no son uno de los cuatro generados', async () => {
    await writeFile(temp.resolve('notas.md'), 'hola', 'utf8');

    const bundle = await readArtifacts(temp.path);

    expect(Object.keys(bundle.files)).toEqual([]);
  });

  it('lanza InputOutputError con la ruta cuando la carpeta no existe', async () => {
    const path = temp.resolve('no-existe');

    const failure = readArtifacts(path);

    await expect(failure).rejects.toBeInstanceOf(InputOutputError);
    await expect(failure).rejects.toThrow(`No se encontró la carpeta "${path}"`);
  });

  it('lanza InputOutputError cuando la ruta es un fichero', async () => {
    const path = temp.resolve('fichero.txt');
    await writeFile(path, 'x', 'utf8');

    await expect(readArtifacts(path)).rejects.toThrow(`La ruta no es una carpeta "${path}"`);
  });

  it('lanza InputOutputError cuando un fichero generado es en realidad un directorio', async () => {
    await mkdir(temp.resolve('llms.txt'));

    await expect(readArtifacts(temp.path)).rejects.toThrow('La ruta no es un fichero');
  });

  it('rechaza un fichero generado que supera el tamaño máximo', async () => {
    await writeFile(temp.resolve('llms.txt'), 'x'.repeat(11), 'utf8');

    await expect(readArtifacts(temp.path, 10)).rejects.toThrow('supera el tamaño máximo de 10 bytes');
  });
});
