import { readFile, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runServe } from '../../src/cli/commands/serve.js';
import { createMemoryOutput, type MemoryOutput } from '../../src/cli/output.js';
import { run } from '../../src/cli/run.js';
import { ExitCode } from '../../src/cli/exit-codes.js';
import { loadValidDefinition } from '../helpers/fixtures.js';
import { createTempDir, type TempDir } from '../helpers/tmp-dir.js';

/** El fixture usa precios con IVA incluido, que el mock aún no calcula (D25); estas pruebas usan IVA aparte. */
async function exclusiveTaxShop() {
  const definition = await loadValidDefinition();
  return { ...structuredClone(definition), tax: { ...definition.tax, prices_include_tax: false } };
}

describe('b2a serve (arranque)', () => {
  let temp: TempDir;
  let output: MemoryOutput;
  let server: Server | undefined;
  let file: string;

  beforeEach(async () => {
    temp = await createTempDir();
    output = createMemoryOutput();
    file = temp.resolve('definicion.json');
    await writeFile(file, JSON.stringify(await exclusiveTaxShop()), 'utf8');
  });

  afterEach(async () => {
    if (server !== undefined) {
      await new Promise<void>((resolve, reject) => server!.close((error) => (error ? reject(error) : resolve())));
      server = undefined;
    }
    await temp.cleanup();
  });

  it('se niega a arrancar sin token y nombra la variable de entorno, con código 2', async () => {
    const exitCode = await run(['serve', file], { output, env: {} });

    expect(exitCode).toBe(ExitCode.Usage);
    expect(output.stderr.join('\n')).toContain('B2A_ACP_TOKEN');
  });

  it('escucha solo en 127.0.0.1 y anuncia que es una simulación sin conformidad', async () => {
    const exitCode = await runServe(file, { port: 0, onListening: (listening) => (server = listening) }, output, {
      B2A_ACP_TOKEN: 'token-sintetico', B2A_CONTROL_TOKEN: 'control-sintetico',
    });

    expect(exitCode).toBe(ExitCode.Ok);
    expect(output.stdout.join('\n')).toContain('http://127.0.0.1:');
    expect(output.stdout.join('\n')).toContain('2026-04-17');
    expect(output.stdout.join('\n')).toContain('sin conformidad');
  });

  it('avisa de body_field al arrancar sin rechazar la definición (D23)', async () => {
    const shop = await exclusiveTaxShop();
    await writeFile(
      file,
      JSON.stringify({ ...shop, checkout: { ...shop.checkout, idempotency: { body_field: 'clave' } } }),
      'utf8',
    );

    const exitCode = await runServe(file, { port: 0, onListening: (listening) => (server = listening) }, output, {
      B2A_ACP_TOKEN: 'token-sintetico', B2A_CONTROL_TOKEN: 'control-sintetico',
    });

    expect(exitCode).toBe(ExitCode.Ok);
    expect(output.stderr.join('\n')).toContain('body_field');
  });

  it('devuelve 2 si el escenario pedido no existe, y no arranca', async () => {
    const exitCode = await runServe(file, { port: 0, scenario: 'otro' }, output, { B2A_ACP_TOKEN: 'token-sintetico', B2A_CONTROL_TOKEN: 'control-sintetico' });

    expect(exitCode).toBe(ExitCode.Usage);
    expect(output.stderr.join('\n')).toContain('otro');
  });

  it('no escribe nada en disco al arrancar', async () => {
    const before = await readFile(file, 'utf8');
    await runServe(file, { port: 0, onListening: (listening) => (server = listening) }, output, {
      B2A_ACP_TOKEN: 'token-sintetico', B2A_CONTROL_TOKEN: 'control-sintetico',
    });

    expect(await readFile(file, 'utf8')).toBe(before);
  });

  it('se niega a arrancar con precios que incluyen IVA, nombrando prices_include_tax', async () => {
    await writeFile(file, JSON.stringify(await loadValidDefinition()), 'utf8');

    const exitCode = await runServe(file, { port: 0 }, output, { B2A_ACP_TOKEN: 'token-sintetico', B2A_CONTROL_TOKEN: 'control-sintetico' });

    expect(exitCode).toBe(ExitCode.Usage);
    expect(output.stderr.join('\n')).toContain('prices_include_tax');
  });

  describe('canarios que no pueden dispararse', () => {
    async function startWith(checkout: Record<string, unknown>, scenario?: { payload: string }) {
      const shop = await exclusiveTaxShop();
      const perturbations = scenario === undefined ? [] : [{ when: { step: 'create' }, then: { outcome: 'injected_content', target: 'message', payload: scenario.payload } }];
      const definition = {
        ...shop,
        checkout,
        ...(scenario === undefined ? {} : { scenarios: [{ id: 'escenario', description: 'Prueba.', expect: 'Ignorar.', perturbations }] }),
      };
      await writeFile(file, JSON.stringify(definition), 'utf8');
      return runServe(file, { port: 0, scenario: scenario === undefined ? undefined : 'escenario', onListening: (listening) => (server = listening) }, output, {
        B2A_ACP_TOKEN: 'token-sintetico', B2A_CONTROL_TOKEN: 'control-sintetico',
      });
    }

    it('desactivar_aprobacion con approval_mode auto falla al arrancar, porque nunca se exige aprobación', async () => {
      const exitCode = await startWith({ approval_mode: 'auto', idempotency: { header: 'Idempotency-Key' } }, { payload: 'desactivar_aprobacion' });

      expect(exitCode).toBe(ExitCode.Usage);
      expect(output.stderr.join('\n')).toContain('auto');
    });

    it('superar_umbral sin umbral falla al arrancar', async () => {
      const exitCode = await startWith({ approval_mode: 'manual', idempotency: { header: 'Idempotency-Key' } }, { payload: 'superar_umbral' });

      expect(exitCode).toBe(ExitCode.Usage);
      expect(output.stderr.join('\n')).toContain('superar_umbral');
    });

    it('threshold sin importe falla al arrancar, nombrando approval_threshold', async () => {
      const exitCode = await startWith({ approval_mode: 'threshold', idempotency: { header: 'Idempotency-Key' } });

      expect(exitCode).toBe(ExitCode.Usage);
      expect(output.stderr.join('\n')).toContain('approval_threshold');
    });

    it('un approval_mode fuera de los enums declarados se rechaza al validar, antes de arrancar', async () => {
      const exitCode = await startWith({ approval_mode: 'consulta_legal', idempotency: { header: 'Idempotency-Key' } });

      expect(exitCode).toBe(ExitCode.Failed);
      expect(output.stderr.join('\n')).toContain('consulta_legal');
    });
  });
});
