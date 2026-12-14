import { link, mkdir, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ARTIFACT_FILE_NAMES } from '../../src/build/artifact-names.js';
import type { GeneratedArtifact } from '../../src/build/build-artifacts.js';
import { writeArtifacts } from '../../src/build/write-artifacts.js';
import { InputOutputError } from '../../src/cli/exit-codes.js';
import { createTempDir, type TempDir } from '../helpers/tmp-dir.js';

const artifacts: readonly GeneratedArtifact[] = [
  { fileName: ARTIFACT_FILE_NAMES.jsonLd, content: '{}\n' },
  { fileName: ARTIFACT_FILE_NAMES.llmsTxt, content: '# llms\n' },
  { fileName: ARTIFACT_FILE_NAMES.robotsTxt, content: 'User-agent: *\n' },
  { fileName: ARTIFACT_FILE_NAMES.sitemapXml, content: '<urlset/>\n' },
];

describe('writeArtifacts', () => {
  let temp: TempDir;

  beforeEach(async () => {
    temp = await createTempDir();
  });

  afterEach(async () => {
    await temp.cleanup();
  });

  it('crea la carpeta, incluidas las intermedias, y escribe los cuatro ficheros', async () => {
    const outDir = temp.resolve('a', 'b', 'salida');

    const written = await writeArtifacts(outDir, artifacts);

    expect(written).toEqual(artifacts.map((artifact) => `${outDir}/${artifact.fileName}`));
    expect((await readdir(outDir)).sort()).toEqual(
      ['llms.txt', 'robots.txt', 'sitemap.xml', 'structured-data.jsonld'],
    );
    expect(await readFile(`${outDir}/llms.txt`, 'utf8')).toBe('# llms\n');
  });

  it('sobrescribe los ficheros generados en una ejecución anterior', async () => {
    const outDir = temp.resolve('salida');
    await mkdir(outDir);
    await writeFile(`${outDir}/llms.txt`, 'antiguo', 'utf8');

    await writeArtifacts(outDir, artifacts);

    expect(await readFile(`${outDir}/llms.txt`, 'utf8')).toBe('# llms\n');
  });

  it('no toca los demás ficheros de la carpeta', async () => {
    const outDir = temp.resolve('salida');
    await mkdir(outDir);
    await writeFile(`${outDir}/notas.md`, 'mis notas', 'utf8');

    await writeArtifacts(outDir, artifacts);

    expect(await readFile(`${outDir}/notas.md`, 'utf8')).toBe('mis notas');
  });

  it('rechaza un destino que es un enlace simbólico y no escribe ningún fichero', async () => {
    const outDir = temp.resolve('salida');
    await mkdir(outDir);
    const target = temp.resolve('objetivo.txt');
    await writeFile(target, 'original', 'utf8');
    await symlink(target, `${outDir}/llms.txt`);

    const failure = writeArtifacts(outDir, artifacts);

    await expect(failure).rejects.toBeInstanceOf(InputOutputError);
    await expect(failure).rejects.toThrow('enlace simbólico o directorio');
    expect(await readFile(target, 'utf8')).toBe('original');
    expect((await readdir(outDir)).sort()).toEqual(['llms.txt']);
  });

  it('rechaza un destino con más de un enlace duro y no modifica el otro fichero', async () => {
    const outDir = temp.resolve('salida');
    await mkdir(outDir);
    const other = temp.resolve('otro.txt');
    await writeFile(other, 'importante', 'utf8');
    await link(other, `${outDir}/robots.txt`);

    await expect(writeArtifacts(outDir, artifacts)).rejects.toThrow('enlace duro');
    expect(await readFile(other, 'utf8')).toBe('importante');
  });

  it('rechaza un destino que es un directorio y no escribe ningún fichero', async () => {
    const outDir = temp.resolve('salida');
    await mkdir(`${outDir}/robots.txt`, { recursive: true });

    await expect(writeArtifacts(outDir, artifacts)).rejects.toThrow('enlace simbólico o directorio');
    expect((await readdir(outDir)).sort()).toEqual(['robots.txt']);
  });

  it('lanza InputOutputError con la ruta cuando la carpeta de salida es un fichero', async () => {
    const outDir = temp.resolve('salida');
    await writeFile(outDir, 'soy un fichero', 'utf8');

    const failure = writeArtifacts(outDir, artifacts);

    await expect(failure).rejects.toBeInstanceOf(InputOutputError);
    await expect(failure).rejects.toThrow(`No se pudo crear la carpeta "${outDir}"`);
  });
});
