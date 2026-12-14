import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fixturePath, readExpected } from '../helpers/fixtures.js';
import { runCliInProcess } from '../helpers/run-cli.js';
import { createTempDir, type TempDir } from '../helpers/tmp-dir.js';

const GENERATED_FILES = ['structured-data.jsonld', 'llms.txt', 'robots.txt', 'sitemap.xml'] as const;
const validFixture = fixturePath('valid', 'tienda-minima.yml');

const runBuild = (args: readonly string[]) => runCliInProcess(['build', ...args]);

describe('b2a build', () => {
  let temp: TempDir;

  beforeEach(async () => {
    temp = await createTempDir();
  });

  afterEach(async () => {
    await temp.cleanup();
  });

  it('genera los cuatro ficheros iguales a los esperados y los lista', async () => {
    const outDir = temp.resolve('salida');

    const result = await runBuild([validFixture, '--out', outDir]);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toEqual([
      ...GENERATED_FILES.map((name) => `Generado: ${join(outDir, name)}`),
      `4 ficheros generados en ${outDir}`,
    ]);
    for (const name of GENERATED_FILES) {
      expect(await readFile(join(outDir, name), 'utf8'), name).toBe(await readExpected(name));
    }
  });

  it('produce ficheros idénticos en dos ejecuciones y sin fechas', async () => {
    const first = temp.resolve('uno');
    const second = temp.resolve('dos');

    await runBuild([validFixture, '--out', first]);
    await runBuild([validFixture, '--out', second]);

    for (const name of GENERATED_FILES) {
      const content = await readFile(join(first, name), 'utf8');
      expect(content, name).toBe(await readFile(join(second, name), 'utf8'));
      expect(content, name).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    }
  });

  it('devuelve 1 con ruta y motivo y no crea la carpeta si la definición es inválida', async () => {
    const outDir = temp.resolve('salida');

    const result = await runBuild([fixturePath('invalid', 'enum-sin-definir.yml'), '--out', outDir]);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toEqual([]);
    expect(result.stderr[0]).toMatch(/^checkout\.approval_mode: .+ \(línea \d+\)$/);
    await expect(stat(outDir)).rejects.toThrow(/ENOENT/);
  });

  it('devuelve 2 cuando falta la opción --out', async () => {
    const result = await runBuild([validFixture]);

    expect(result.exitCode).toBe(2);
    expect(result.stderr[0]).toBe("error: falta la opción obligatoria '--out <carpeta>'");
  });

  it('devuelve 2 con la ruta cuando --out apunta a un fichero', async () => {
    const outDir = temp.resolve('salida');
    await writeFile(outDir, 'soy un fichero', 'utf8');

    const result = await runBuild([validFixture, '--out', outDir]);

    expect(result.exitCode).toBe(2);
    expect(result.stderr[0]).toContain(`No se pudo crear la carpeta "${outDir}"`);
  });

  it('devuelve 2 cuando el fichero de definición no existe', async () => {
    const result = await runBuild([temp.resolve('no-existe.yml'), '--out', temp.resolve('salida')]);

    expect(result.exitCode).toBe(2);
    expect(result.stderr[0]).toContain('No se encontró el fichero');
  });

  it('genera igualmente cuando solo hay un aviso y lo muestra por stderr', async () => {
    const source = await readFile(validFixture, 'utf8');
    const definition = temp.resolve('sin-idempotencia.yml');
    await writeFile(definition, source.replace('  idempotency:\n    header: Idempotency-Key\n', ''), 'utf8');

    const result = await runBuild([definition, '--out', temp.resolve('salida')]);

    expect(result.exitCode).toBe(0);
    expect(result.stderr[0]).toMatch(/^aviso: checkout\.idempotency: /);
  });
});
