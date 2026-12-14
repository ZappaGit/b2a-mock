import { describe, expect, it } from 'vitest';
import { BUILTIN_POINT_IDS } from '../../../src/audit/builtin-ids.js';
import { DEFAULT_POINTS } from '../../../src/audit/default-points.js';
import { evaluatePoint } from '../../../src/audit/evaluate.js';
import { resolvePoints } from '../../../src/audit/resolve-points.js';
import { goldenBundle, replaceInFile, withoutFile } from '../../helpers/audit-bundle.js';

const golden = await goldenBundle();
const ids = (points: readonly { id: string }[]) => points.map((point) => point.id);

describe('resolvePoints', () => {
  it('sin sección audit devuelve los 8 puntos por defecto sin personalizar', () => {
    const resolved = resolvePoints(undefined);

    expect(ids(resolved.points)).toEqual([...BUILTIN_POINT_IDS]);
    expect(resolved.disabledPoints).toEqual([]);
    expect(resolved.customized).toBe(false);
  });

  it('desactivar un punto lo quita de la lista y lo registra', () => {
    const resolved = resolvePoints({ overrides: [{ id: 'llms-txt', enabled: false }] });

    expect(ids(resolved.points)).not.toContain('llms-txt');
    expect(resolved.points).toHaveLength(7);
    expect(resolved.disabledPoints).toEqual(['llms-txt']);
    expect(resolved.customized).toBe(true);
  });

  it('enabled: true no cambia nada en la lista', () => {
    const resolved = resolvePoints({ overrides: [{ id: 'llms-txt', enabled: true }] });

    expect(ids(resolved.points)).toEqual([...BUILTIN_POINT_IDS]);
    expect(resolved.disabledPoints).toEqual([]);
  });

  it('cambiar la severidad convierte un fallo en un aviso', () => {
    const resolved = resolvePoints({ overrides: [{ id: 'llms-txt', severity: 'warn' }] });
    const point = resolved.points.find((candidate) => candidate.id === 'llms-txt');
    const broken = replaceInFile(golden, 'llms.txt', '> Comercio ficticio', 'Comercio ficticio');

    expect(point && evaluatePoint(point, broken).status).toBe('warn');
  });

  it('no modifica los puntos por defecto compartidos', () => {
    resolvePoints({ overrides: [{ id: 'llms-txt', severity: 'warn' }, { id: 'robots-sitemap', enabled: false }] });

    expect(DEFAULT_POINTS.find((point) => point.id === 'llms-txt')?.severity).toBe('fail');
    expect(DEFAULT_POINTS).toHaveLength(8);
  });

  it('añade los puntos propios al final con sus comprobaciones compiladas', () => {
    const resolved = resolvePoints({
      points: [
        {
          id: 'llms-presente',
          title: 'llms.txt presente',
          recommendation: 'Genera llms.txt.',
          checks: [{ kind: 'file-exists', file: 'llms.txt' }],
        },
      ],
    });
    const custom = resolved.points.at(-1);

    expect(custom?.id).toBe('llms-presente');
    expect(custom?.severity).toBe('fail');
    expect(custom && evaluatePoint(custom, golden).status).toBe('pass');
    expect(resolved.customized).toBe(true);
  });

  it('un punto propio que falla aporta su recomendación', () => {
    const resolved = resolvePoints({
      points: [
        {
          id: 'llms-presente',
          title: 'llms.txt presente',
          severity: 'warn',
          recommendation: 'Genera llms.txt.',
          checks: [{ kind: 'file-exists', file: 'llms.txt' }],
        },
      ],
    });
    const custom = resolved.points.at(-1);
    const result = custom && evaluatePoint(custom, withoutFile(golden, 'llms.txt'));

    expect(result?.status).toBe('warn');
    expect(result?.recommendation).toBe('Genera llms.txt.');
  });
});
