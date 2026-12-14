import { readFile, writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fixturePath as fixture } from '../helpers/fixtures.js';
import { runCliInProcess as runValidate } from '../helpers/run-cli.js';
import { createTempDir, type TempDir } from '../helpers/tmp-dir.js';

describe('b2a validate', () => {
  let temp: TempDir;

  beforeEach(async () => {
    temp = await createTempDir();
  });

  afterEach(async () => {
    await temp.cleanup();
  });

  it('devuelve 0 y confirma que una definición válida es válida', async () => {
    const path = fixture('valid', 'tienda-minima.yml');

    const result = await runValidate(['validate', path]);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toEqual([`OK: ${path} es válido`]);
    expect(result.stderr).toEqual([]);
  });

  it.each([
    ['availability-solo-dominio.yml', 'products[0].availability: '],
    ['moneda-impuesto-incoherente.yml', 'products[0].price.currency: '],
    ['idempotencia-duplicada.yml', 'checkout.idempotency.body_field: '],
    ['enum-sin-definir.yml', 'checkout.approval_mode: '],
  ])('devuelve 1 con ruta y motivo para %s', async (file, prefix) => {
    const path = fixture('invalid', file);

    const result = await runValidate(['validate', path]);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toEqual([]);
    expect(result.stderr[0]).toMatch(new RegExp(`^${prefix.replace(/[[\]]/g, '\\$&')}.+ \\(línea \\d+\\)$`));
    expect(result.stderr.at(-1)).toBe(`1 error en ${path}`);
  });

  it('lista todos los errores y cuenta el total en plural', async () => {
    const path = fixture('invalid', 'multiples-problemas.yml');

    const result = await runValidate(['validate', path]);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toHaveLength(4);
    expect(result.stderr.at(-1)).toBe(`3 errores en ${path}`);
  });

  it('con cientos de errores muestra los 100 primeros, cuántos se omiten y el total', async () => {
    const base = await readFile(fixture('valid', 'tienda-minima.yml'), 'utf8');
    const path = temp.resolve('muchos-errores.yml');
    await writeFile(path, `${base}\n${Array.from({ length: 500 }, (_u, i) => `extra_${i}: 1`).join('\n')}\n`, 'utf8');

    const result = await runValidate(['validate', path]);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toHaveLength(102);
    expect(result.stderr.at(-2)).toBe('… y 400 errores más sin mostrar');
    expect(result.stderr.at(-1)).toBe(`500 errores en ${path}`);
  });

  it('devuelve 2 y nombra la ruta cuando el fichero no existe', async () => {
    const path = fixture('valid', 'no-existe.yml');

    const result = await runValidate(['validate', path]);

    expect(result.exitCode).toBe(2);
    expect(result.stderr[0]).toContain(`No se encontró el fichero "${path}"`);
  });

  it.each([
    [['validate'], "error: falta el argumento obligatorio 'fichero'"],
    [['validate', '--zzz', 'f.yml'], "error: opción desconocida '--zzz'"],
    [['inexistente'], "error: comando desconocido 'inexistente'"],
    [['validate', 'a.yml', 'b.yml'], 'error: demasiados argumentos'],
    [['build', 'a.yml', '--out'], "error: la opción '--out <carpeta>' necesita un valor"],
  ])('devuelve 2 con el mensaje de uso en español para %j', async (args, message) => {
    const result = await runValidate(args);

    expect(result.exitCode).toBe(2);
    expect(result.stderr[0]).toBe(message);
  });

  it('devuelve 0 y lista los comandos con --help', async () => {
    const result = await runValidate(['--help']);

    expect(result.exitCode).toBe(0);
    expect(result.stdout.join('\n')).toContain('validate');
  });

  it('avisa por stderr de la idempotencia ausente sin fallar', async () => {
    const source = await readFile(fixture('valid', 'tienda-minima.yml'), 'utf8');
    const path = temp.resolve('sin-idempotencia.yml');
    await writeFile(path, source.replace('  idempotency:\n    header: Idempotency-Key\n', ''), 'utf8');

    const result = await runValidate(['validate', path]);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toEqual([`OK: ${path} es válido`]);
    expect(result.stderr[0]).toMatch(/^aviso: checkout\.idempotency: .+ \(línea \d+\)$/);
  });
});
