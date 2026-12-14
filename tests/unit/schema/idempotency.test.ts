import { describe, expect, it } from 'vitest';
import { formatPath } from '../../../src/load/format-issues.js';
import { checkIdempotency, idempotencyWarnings } from '../../../src/schema/rules/idempotency.js';
import {
  definitionWith,
  definitionWithout,
  validDefinition,
} from '../../helpers/definition-factory.js';

const BOTH_PLACES = { header: 'Idempotency-Key', body_field: 'idempotency_key' };

describe('checkIdempotency', () => {
  it('acepta la clave definida solo en la cabecera', () => {
    expect(checkIdempotency(validDefinition())).toEqual([]);
  });

  it('acepta la clave definida solo en el cuerpo', () => {
    const raw = definitionWith([['checkout', 'idempotency'], { body_field: 'idempotency_key' }]);

    expect(checkIdempotency(raw)).toEqual([]);
  });

  it('rechaza la clave definida en cabecera y en cuerpo, señalando el cuerpo', () => {
    const issues = checkIdempotency(definitionWith([['checkout', 'idempotency'], BOTH_PLACES]));

    expect(issues).toHaveLength(1);
    expect(formatPath(issues[0]?.path ?? [])).toBe('checkout.idempotency.body_field');
    expect(issues[0]?.message).toContain('cabecera');
    expect(issues[0]?.message).toContain('Idempotency-Key');
  });

  it.each(['texto', null, { checkout: 3 }])('no lanza con una entrada mal formada: %j', (raw) => {
    expect(checkIdempotency(raw)).toEqual([]);
  });
});

describe('idempotencyWarnings', () => {
  it('no avisa cuando hay una clave definida', () => {
    expect(idempotencyWarnings(validDefinition())).toEqual([]);
  });

  it.each([
    ['sin sección idempotency', definitionWithout(['checkout', 'idempotency'])],
    ['con idempotency vacía', definitionWith([['checkout', 'idempotency'], {}])],
  ])('avisa de que no hay ninguna clave %s', (_name, raw) => {
    const warnings = idempotencyWarnings(raw);

    expect(warnings).toHaveLength(1);
    expect(formatPath(warnings[0]?.path ?? [])).toBe('checkout.idempotency');
    expect(warnings[0]?.message).toContain('ninguna clave de idempotencia');
  });

  it('no avisa cuando falta la sección checkout, que es un error estructural', () => {
    expect(idempotencyWarnings(definitionWithout(['checkout']))).toEqual([]);
  });
});
