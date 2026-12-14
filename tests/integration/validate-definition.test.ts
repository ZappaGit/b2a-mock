import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { InputOutputError } from '../../src/cli/exit-codes.js';
import { formatPath } from '../../src/load/format-issues.js';
import {
  validateDefinitionFile,
  validateDefinitionSource,
} from '../../src/load/validate-definition.js';
import { fixturePath as fixture } from '../helpers/fixtures.js';

function located(issues: readonly { path: readonly (string | number)[]; message: string }[]) {
  return issues.map((issue) => ({ path: formatPath(issue.path), message: issue.message }));
}

describe('validateDefinitionFile: definiciones válidas', () => {
  it('acepta el fixture YAML sin errores ni avisos y devuelve la definición', async () => {
    const result = await validateDefinitionFile(fixture('valid', 'tienda-minima.yml'));

    expect(result.issues).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.definition?.business.name).toBe('Tienda Sintética Demo');
  });

  it('carga el mismo contenido desde YAML y desde JSON con tabuladores', async () => {
    const fromYaml = await validateDefinitionFile(fixture('valid', 'tienda-minima.yml'));
    const fromJson = await validateDefinitionFile(fixture('valid', 'tienda-minima.json'));

    expect(fromJson.issues).toEqual([]);
    expect(fromYaml.definition).toBeDefined();
    expect(fromJson.definition).toEqual(fromYaml.definition);
  });
});

describe('validateDefinitionFile: las cuatro reglas del ADR', () => {
  it.each([
    ['availability-solo-dominio.yml', 'products[0].availability', 'solo se indica el dominio'],
    ['moneda-impuesto-incoherente.yml', 'products[0].price.currency', 'se espera EUR'],
    ['idempotencia-duplicada.yml', 'checkout.idempotency.body_field', 'ya está definida en la cabecera'],
    ['enum-sin-definir.yml', 'checkout.approval_mode', 'no definido en enums.approval_mode'],
  ])('%s se rechaza con la ruta %s', async (file, path, fragment) => {
    const result = await validateDefinitionFile(fixture('invalid', file));

    expect(result.definition).toBeUndefined();
    expect(result.issues).toHaveLength(1);
    expect(formatPath(result.issues[0]?.path ?? [])).toBe(path);
    expect(result.issues[0]?.message).toContain(fragment);
    expect(result.issues[0]?.line).toBeTypeOf('number');
  });

  it('devuelve los tres problemas a la vez, con línea y ordenados por posición', async () => {
    const result = await validateDefinitionFile(fixture('invalid', 'multiples-problemas.yml'));

    expect(located(result.issues).map((issue) => issue.path)).toEqual([
      'products[0].price.currency',
      'products[0].availability',
      'checkout.approval_mode',
    ]);
    const lines = result.issues.map((issue) => issue.line ?? 0);
    expect(lines).toEqual([...lines].sort((a, b) => a - b));
    expect(lines.every((line) => line > 0)).toBe(true);
  });

  it('produce siempre el mismo resultado para la misma entrada', async () => {
    const first = await validateDefinitionFile(fixture('invalid', 'multiples-problemas.yml'));
    const second = await validateDefinitionFile(fixture('invalid', 'multiples-problemas.yml'));

    expect(second.issues).toEqual(first.issues);
  });
});

describe('validateDefinitionSource: otros casos', () => {
  it('informa del error de sintaxis YAML sin ejecutar el resto de reglas', () => {
    const result = validateDefinitionSource('a: [1, 2\n');

    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]?.syntax).toBe(true);
    expect(result.definition).toBeUndefined();
  });

  it('informa solo de los primeros 100 errores y cuenta los omitidos', async () => {
    const base = await readFile(fixture('valid', 'tienda-minima.yml'), 'utf8');
    const unknownKeys = Array.from({ length: 500 }, (_unused, index) => `extra_${index}: 1`).join('\n');

    const result = validateDefinitionSource(`${base}\n${unknownKeys}\n`);

    expect(result.issues).toHaveLength(100);
    expect(result.omittedIssues).toBe(400);
  });

  it('valida en tiempo acotado una definición con 20 000 claves desconocidas', async () => {
    const base = await readFile(fixture('valid', 'tienda-minima.yml'), 'utf8');
    const unknownKeys = Array.from({ length: 20_000 }, (_unused, index) => `extra_${index}: 1`).join('\n');

    const start = performance.now();
    const result = validateDefinitionSource(`${base}\n${unknownKeys}\n`);

    expect(result.omittedIssues).toBeGreaterThan(0);
    // Acotado: unos 0,5 s. Localizar la línea de cada uno de los 20 000 errores tardaba 8 s (cuadrático).
    expect(performance.now() - start).toBeLessThan(3000);
  }, 60_000);

  it('rechaza una raíz que no es un objeto', () => {
    const result = validateDefinitionSource('- uno\n- dos\n');

    expect(located(result.issues)[0]?.path).toBe('(raíz)');
  });

  it('avisa, sin rechazar, cuando no hay clave de idempotencia', async () => {
    const { readFile } = await import('node:fs/promises');
    const source = (await readFile(fixture('valid', 'tienda-minima.yml'), 'utf8')).replace(
      '  idempotency:\n    header: Idempotency-Key\n',
      '',
    );

    const result = validateDefinitionSource(source);

    expect(result.issues).toEqual([]);
    expect(result.definition).toBeDefined();
    expect(located(result.warnings).map((warning) => warning.path)).toEqual(['checkout.idempotency']);
  });

  it('lanza InputOutputError cuando el fichero no existe', async () => {
    await expect(validateDefinitionFile(fixture('valid', 'no-existe.yml'))).rejects.toBeInstanceOf(
      InputOutputError,
    );
  });
});
