import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { validateDefinitionFile } from '../../src/load/validate-definition.js';
import { runCli } from '../helpers/run-cli.js';
import { createTempDir, type TempDir } from '../helpers/tmp-dir.js';

/**
 * Fija las afirmaciones comprobables de examples/tostadero-sintetico/README.md (resumen del audit,
 * un Product por producto, precios sin IVA, rutas vetadas) para que la documentación no se desfase.
 */
const EXAMPLE_DEFINITION = join(import.meta.dirname, '../../examples/tostadero-sintetico/definicion.yml');
const AGENT_COUNT = 3;
const SUMMARY_LINE =
  'Resumen: 6 de 6 comprobables aprobados | 0 avisos | 0 fallos | 2 no aplican en fase 1';

interface ProductNode {
  readonly '@type': string;
  readonly offers: { readonly priceSpecification: { readonly valueAddedTaxIncluded: boolean } };
}

describe('b2a (proceso real): examples/tostadero-sintetico', () => {
  let temp: TempDir;
  let outDir: string;

  beforeEach(async () => {
    temp = await createTempDir();
    outDir = temp.resolve('salida');
  });

  afterEach(async () => {
    await temp.cleanup();
  });

  it('build y audit salen con 0 y el audit aprueba los 6 puntos comprobables', async () => {
    const build = await runCli(['build', EXAMPLE_DEFINITION, '--out', outDir]);
    const audit = await runCli(['audit', outDir]);

    expect(build.exitCode).toBe(0);
    expect(audit.exitCode).toBe(0);
    expect(audit.stdout).toContain(SUMMARY_LINE);
  });

  it('el JSON-LD tiene un Product por producto de la definición y todos con precio sin IVA', async () => {
    const validation = await validateDefinitionFile(EXAMPLE_DEFINITION);
    if (validation.definition === undefined) {
      throw new Error('el ejemplo debe producir una definición válida');
    }

    await runCli(['build', EXAMPLE_DEFINITION, '--out', outDir]);
    const jsonLd = JSON.parse(await readFile(join(outDir, 'structured-data.jsonld'), 'utf8')) as {
      '@graph': readonly ProductNode[];
    };
    const products = jsonLd['@graph'].filter((node) => node['@type'] === 'Product');

    expect(products).toHaveLength(validation.definition.products.length);
    expect(products.map((node) => node.offers.priceSpecification.valueAddedTaxIncluded)).toEqual(
      products.map(() => false),
    );
  });

  it('robots.txt veta /checkout y /cuenta a cada agente', async () => {
    await runCli(['build', EXAMPLE_DEFINITION, '--out', outDir]);
    const robots = await readFile(join(outDir, 'robots.txt'), 'utf8');

    expect(robots.match(/^Disallow: \/checkout$/gm)).toHaveLength(AGENT_COUNT);
    expect(robots.match(/^Disallow: \/cuenta$/gm)).toHaveLength(AGENT_COUNT);
  });
});
