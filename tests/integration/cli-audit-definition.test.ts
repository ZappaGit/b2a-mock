import { readFile, writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fixturePath } from '../helpers/fixtures.js';
import { runCliInProcess as runCli } from '../helpers/run-cli.js';
import { createTempDir, type TempDir } from '../helpers/tmp-dir.js';

const definition = fixturePath('valid', 'tienda-con-audit.yml');

describe('b2a audit --definition', () => {
  let temp: TempDir;
  let generated: string;

  beforeEach(async () => {
    temp = await createTempDir();
    generated = temp.resolve('salida');
    await runCli(['build', definition, '--out', generated]);
  });

  afterEach(async () => {
    await temp.cleanup();
  });

  it('aplica las desactivaciones, las severidades y los puntos propios del fichero', async () => {
    const result = await runCli(['audit', generated, '--definition', definition]);

    expect(result.exitCode).toBe(0);
    expect(result.stdout.join('\n')).not.toContain('(robots-sitemap)');
    expect(result.stdout.some((line) => /^\[PASS\]\s+\d+\. Política de devoluciones citada en llms\.txt \(devoluciones-en-llms\)$/.test(line))).toBe(true);
    expect(result.stdout).toContain('Puntos desactivados: robots-sitemap');
    expect(result.stdout.at(-2)).toBe(
      'Resumen: 6 de 6 comprobables aprobados | 0 avisos | 0 fallos | 2 no aplican en fase 1',
    );
    expect(result.stdout[1]).toContain('ajustada por la definición');
  });

  it('con severidad warn un problema es un aviso y no cambia el código de salida', async () => {
    const llms = temp.resolve('salida', 'llms.txt');
    await writeFile(llms, (await readFile(llms, 'utf8')).replace('> Comercio ficticio', 'Comercio ficticio'), 'utf8');

    const withDefinition = await runCli(['audit', generated, '--definition', definition]);
    const withoutDefinition = await runCli(['audit', generated]);

    expect(withDefinition.exitCode).toBe(0);
    expect(withDefinition.stdout.some((line) => line.startsWith('[AVISO]'))).toBe(true);
    expect(withoutDefinition.exitCode).toBe(1);
  });

  it('un punto propio que falla hace fallar la auditoría', async () => {
    const llms = temp.resolve('salida', 'llms.txt');
    await writeFile(llms, (await readFile(llms, 'utf8')).replaceAll('Política de devoluciones', 'Devoluciones'), 'utf8');

    const result = await runCli(['audit', generated, '--definition', definition]);

    expect(result.exitCode).toBe(1);
    expect(result.stdout.join('\n')).toContain('problema: llms.txt no contiene «Política de devoluciones»');
  });

  it('muestra en el informe los avisos de la definición', async () => {
    const source = await readFile(definition, 'utf8');
    const path = temp.resolve('sin-idempotencia.yml');
    await writeFile(path, source.replace('  idempotency:\n    header: Idempotency-Key\n', ''), 'utf8');

    const result = await runCli(['audit', generated, '--definition', path]);

    expect(result.exitCode).toBe(0);
    expect(result.stdout.join('\n')).toContain('aviso de la definición: checkout.idempotency: ');
  });

  it('con una definición inválida devuelve 1 con sus errores y no audita', async () => {
    const result = await runCli(['audit', generated, '--definition', fixturePath('invalid', 'audit-id-desconocido.yml')]);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toEqual([]);
    expect(result.stderr[0]).toMatch(/^audit\.overrides\[0\]\.id: id desconocido «inventado»/);
  });

  it('devuelve 2 cuando el fichero de definición no existe', async () => {
    const result = await runCli(['audit', generated, '--definition', temp.resolve('no-existe.yml')]);

    expect(result.exitCode).toBe(2);
    expect(result.stderr[0]).toContain('No se encontró el fichero');
  });
});
