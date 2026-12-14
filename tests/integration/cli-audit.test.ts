import { writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fixturePath } from '../helpers/fixtures.js';
import { runCliInProcess as runCli } from '../helpers/run-cli.js';
import { createTempDir, type TempDir } from '../helpers/tmp-dir.js';

const SUMMARY_LINE =
  'Resumen: 6 de 6 comprobables aprobados | 0 avisos | 0 fallos | 2 no aplican en fase 1';

describe('b2a audit', () => {
  let temp: TempDir;
  let generated: string;

  beforeEach(async () => {
    temp = await createTempDir();
    generated = temp.resolve('salida');
    await runCli(['build', fixturePath('valid', 'tienda-minima.yml'), '--out', generated]);
  });

  afterEach(async () => {
    await temp.cleanup();
  });

  it('devuelve 0 con el resumen cuando los ficheros generados son correctos', async () => {
    const result = await runCli(['audit', generated]);

    expect(result.exitCode).toBe(0);
    expect(result.stdout[0]).toBe(`b2a audit — carpeta: ${generated}`);
    expect(result.stdout.at(-1)).toBe(SUMMARY_LINE);
    expect(result.stderr).toEqual([]);
  });

  it('imprime JSON válido con --format json', async () => {
    const result = await runCli(['audit', generated, '--format', 'json']);

    const parsed = JSON.parse(result.stdout.join('\n'));
    expect(result.exitCode).toBe(0);
    expect(parsed.summary).toEqual({
      total: 8, comprobables: 6, pass: 6, warn: 0, fail: 0, no_aplica_fase_1: 2,
    });
  });

  it('devuelve 1 y marca el punto cuando un fichero generado está estropeado', async () => {
    await writeFile(temp.resolve('salida', 'llms.txt'), '', 'utf8');

    const result = await runCli(['audit', generated]);

    expect(result.exitCode).toBe(1);
    expect(result.stdout.some((line) => line.startsWith('[FALLO]'))).toBe(true);
    expect(result.stdout.at(-1)).toContain('fallos');
  });

  it('una carpeta sin ficheros generados hace fallar los 6 puntos comprobables', async () => {
    const result = await runCli(['audit', temp.path]);

    expect(result.exitCode).toBe(1);
    expect(result.stdout.at(-1)).toBe(
      'Resumen: 0 de 6 comprobables aprobados | 0 avisos | 6 fallos | 2 no aplican en fase 1',
    );
  });

  it('devuelve 2 y nombra la carpeta cuando no existe', async () => {
    const missing = temp.resolve('no-existe');

    const result = await runCli(['audit', missing]);

    expect(result.exitCode).toBe(2);
    expect(result.stderr[0]).toContain(`No se encontró la carpeta "${missing}"`);
  });

  it.each([
    [['audit'], "error: falta el argumento obligatorio 'carpeta'"],
    [['audit', '.', '--format', 'xml'], "error: valor 'xml' no válido para la opción '--format <formato>'. Valores permitidos: text, json"],
  ])('devuelve 2 con el mensaje de uso en español para %j', async (args, message) => {
    const result = await runCli(args);

    expect(result.exitCode).toBe(2);
    expect(result.stderr[0]).toBe(message);
  });
});
