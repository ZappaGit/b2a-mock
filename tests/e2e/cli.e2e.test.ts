import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fixturePath, readExpected } from '../helpers/fixtures.js';
import { runCli, runCliPiped } from '../helpers/run-cli.js';
import { createTempDir, type TempDir } from '../helpers/tmp-dir.js';

const GENERATED_FILES = ['structured-data.jsonld', 'llms.txt', 'robots.txt', 'sitemap.xml'] as const;
const validFixture = fixturePath('valid', 'tienda-minima.yml');
const SUMMARY_LINE =
  'Resumen: 6 de 6 comprobables aprobados | 0 avisos | 0 fallos | 2 no aplican en fase 1';

describe('b2a (proceso real): validate', () => {
  it('sale con 0 y confirma una definición válida', async () => {
    const result = await runCli(['validate', validFixture]);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe(`OK: ${validFixture} es válido\n`);
  });

  it('acepta la misma definición escrita como JSON', async () => {
    const result = await runCli(['validate', fixturePath('valid', 'tienda-minima.json')]);

    expect(result.exitCode).toBe(0);
  });

  it.each([
    ['availability-solo-dominio.yml', 'products[0].availability: solo se indica el dominio'],
    ['moneda-impuesto-incoherente.yml', 'products[0].price.currency: la moneda USD es incoherente con el impuesto VAT de ES'],
    ['idempotencia-duplicada.yml', 'checkout.idempotency.body_field: la clave de idempotencia ya está definida en la cabecera'],
    ['enum-sin-definir.yml', 'checkout.approval_mode: valor «robot» no definido en enums.approval_mode'],
  ])('sale con 1 y escribe «ruta: motivo» en stderr para %s', async (file, line) => {
    const result = await runCli(['validate', fixturePath('invalid', file)]);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain(line);
  });

  it('sale con 2 y explica el uso cuando falta el fichero', async () => {
    const result = await runCli(['validate']);

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("error: falta el argumento obligatorio 'fichero'");
  });

  it('sale con 0 y lista los tres comandos con --help', async () => {
    const result = await runCli(['--help']);

    expect(result.exitCode).toBe(0);
    for (const command of ['validate', 'build', 'audit']) {
      expect(result.stdout).toContain(command);
    }
  });
});

describe('b2a (proceso real): build y audit', () => {
  let temp: TempDir;
  let outDir: string;

  beforeEach(async () => {
    temp = await createTempDir();
    outDir = temp.resolve('salida');
  });

  afterEach(async () => {
    await temp.cleanup();
  });

  it('build genera ficheros idénticos a los esperados y audit los da por buenos', async () => {
    const build = await runCli(['build', validFixture, '--out', outDir]);
    const audit = await runCli(['audit', outDir]);

    expect(build.exitCode).toBe(0);
    for (const name of GENERATED_FILES) {
      expect(await readFile(join(outDir, name), 'utf8'), name).toBe(await readExpected(name));
    }
    expect(audit.exitCode).toBe(0);
    expect(audit.stdout).toContain(SUMMARY_LINE);
  });

  it('build con una definición inválida sale con 1 y no crea la carpeta', async () => {
    const result = await runCli(['build', fixturePath('invalid', 'enum-sin-definir.yml'), '--out', outDir]);

    expect(result.exitCode).toBe(1);
    await expect(stat(outDir)).rejects.toThrow(/ENOENT/);
  });

  it('build sale con 2 cuando --out apunta a un fichero', async () => {
    await writeFile(outDir, 'soy un fichero', 'utf8');

    const result = await runCli(['build', validFixture, '--out', outDir]);

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('No se pudo crear la carpeta');
  });

  it('audit --format json imprime un JSON con los puntos comprobables y los no aplicables', async () => {
    await runCli(['build', validFixture, '--out', outDir]);

    const result = await runCli(['audit', outDir, '--format', 'json']);

    const report = JSON.parse(result.stdout);
    expect(result.exitCode).toBe(0);
    expect(report.summary).toEqual({ total: 8, comprobables: 6, pass: 6, warn: 0, fail: 0, no_aplica_fase_1: 2 });
    expect(report.points.at(-1).status).toBe('no_aplica_fase_1');
  });

  it('audit sale con 1 cuando un fichero generado se estropea', async () => {
    await runCli(['build', validFixture, '--out', outDir]);
    await writeFile(join(outDir, 'llms.txt'), '', 'utf8');

    const result = await runCli(['audit', outDir]);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('[FALLO]');
  });

  it('audit no muestra un error de tubería rota cuando el lector cierra la salida', async () => {
    await runCli(['build', validFixture, '--out', outDir]);

    const result = await runCliPiped(['audit', outDir], 'true');

    expect(result.stderr).toBe('');
  });

  it('audit sale con 2 cuando la carpeta no existe', async () => {
    const result = await runCli(['audit', temp.resolve('no-existe')]);

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('No se encontró la carpeta');
  });

  it('audit --definition aplica la sección audit del fichero', async () => {
    const definition = fixturePath('valid', 'tienda-con-audit.yml');
    await runCli(['build', definition, '--out', outDir]);

    const result = await runCli(['audit', outDir, '--definition', definition]);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Puntos desactivados: robots-sitemap');
    expect(result.stdout).toContain('(devoluciones-en-llms)');
  });

  it('audit --definition con un id desconocido sale con 1 y señala la ruta', async () => {
    await runCli(['build', validFixture, '--out', outDir]);

    const result = await runCli(['audit', outDir, '--definition', fixturePath('invalid', 'audit-id-desconocido.yml')]);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('audit.overrides[0].id: id desconocido «inventado»');
  });
});
