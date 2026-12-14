import { describe, expect, it } from 'vitest';
import { formatPath } from '../../../src/load/format-issues.js';
import { checkEnumReferences } from '../../../src/schema/rules/enum-references.js';
import {
  definitionWith,
  definitionWithout,
  validDefinition,
} from '../../helpers/definition-factory.js';

function located(raw: unknown) {
  return checkEnumReferences(raw).map((issue) => ({
    path: formatPath(issue.path),
    message: issue.message,
  }));
}

describe('checkEnumReferences', () => {
  it('acepta una definición cuyos valores están todos definidos', () => {
    expect(located(validDefinition())).toEqual([]);
  });

  it('reporta un approval_mode usado y no definido, con los valores definidos', () => {
    const issues = located(definitionWith([['checkout', 'approval_mode'], 'robot']));

    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('checkout.approval_mode');
    expect(issues[0]?.message).toContain('«robot»');
    expect(issues[0]?.message).toContain('enums.approval_mode');
    expect(issues[0]?.message).toContain('auto, manual, threshold');
  });

  it('no lista más de 20 valores definidos en el mensaje', () => {
    const values = Array.from({ length: 40 }, (_unused, index) => `valor_${index}`);

    const issues = located(
      definitionWith([['enums', 'approval_mode'], values], [['checkout', 'approval_mode'], 'otro']),
    );

    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain('valor_19');
    expect(issues[0]?.message).not.toContain('valor_20');
    expect(issues[0]?.message).toContain('…');
  });

  it('reporta el fulfillment no definido señalando el producto concreto', () => {
    const issues = located(definitionWith([['products', 0, 'fulfillment'], 'dron']));

    expect(issues.map((issue) => issue.path)).toEqual(['products[0].fulfillment']);
  });

  it('reporta un enum usado pero no declarado en enums', () => {
    const raw = definitionWith([['enums'], { approval_mode: ['auto', 'manual'] }]);

    const issues = located(raw);

    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('products[0].fulfillment');
    expect(issues[0]?.message).toContain('fulfillment_type');
    expect(issues[0]?.message).toContain('no está declarado');
  });

  it('reporta un nombre de enum desconocido dentro de enums', () => {
    const issues = located(definitionWith([['enums', 'color'], ['rojo']]));

    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('enums.color');
    expect(issues[0]?.message).toContain('desconocido');
  });

  it('reporta los dos usos cuando falta toda la sección enums, sin lanzar', () => {
    const issues = located(definitionWithout(['enums']));

    expect(issues.map((issue) => issue.path)).toEqual(['checkout.approval_mode', 'products[0].fulfillment']);
  });

  it('ignora los valores que no son texto, que ya rechaza el esquema', () => {
    expect(located(definitionWith([['checkout', 'approval_mode'], 5]))).toEqual([]);
  });
});
