import { describe, expect, it } from 'vitest';
import { evaluatePoint, exitCodeFor, summarize } from '../../../src/audit/evaluate.js';
import type { ArtifactBundle, AuditPoint, Check, PointResult } from '../../../src/audit/types.js';

const bundle: ArtifactBundle = { files: {} };
const passing: Check = () => [{ passed: true, message: 'todo bien' }];
const failing: Check = () => [{ passed: false, message: 'algo falla' }];

function point(overrides: Partial<AuditPoint> = {}): AuditPoint {
  return {
    id: 'punto',
    title: 'Punto de prueba',
    severity: 'fail',
    recommendation: 'Corrígelo.',
    checks: [passing],
    ...overrides,
  };
}

function result(status: PointResult['status']): PointResult {
  return { id: status, title: status, status, evidence: [], problems: [], recommendation: '' };
}

describe('evaluatePoint', () => {
  it('es pass y recoge la evidencia cuando todas las comprobaciones se cumplen', () => {
    const outcome = evaluatePoint(point(), bundle);

    expect(outcome.status).toBe('pass');
    expect(outcome.evidence).toEqual(['todo bien']);
    expect(outcome.problems).toEqual([]);
  });

  it('es fail con los problemas cuando falla una comprobación de severidad fail', () => {
    const outcome = evaluatePoint(point({ checks: [passing, failing] }), bundle);

    expect(outcome.status).toBe('fail');
    expect(outcome.problems).toEqual(['algo falla']);
    expect(outcome.evidence).toEqual(['todo bien']);
  });

  it('es warn cuando falla una comprobación de severidad warn', () => {
    const outcome = evaluatePoint(point({ severity: 'warn', checks: [failing] }), bundle);

    expect(outcome.status).toBe('warn');
  });

  it('conserva título y recomendación del punto', () => {
    const outcome = evaluatePoint(point(), bundle);

    expect(outcome).toMatchObject({ id: 'punto', title: 'Punto de prueba', recommendation: 'Corrígelo.' });
  });

  it('devuelve no_aplica_fase_1 con su motivo sin ejecutar ninguna comprobación', () => {
    const explosive: Check = () => {
      throw new Error('no debería ejecutarse');
    };

    const outcome = evaluatePoint(
      point({ checks: [explosive], notApplicableReason: 'requiere un servidor (fase 2)' }),
      bundle,
    );

    expect(outcome.status).toBe('no_aplica_fase_1');
    expect(outcome.reason).toBe('requiere un servidor (fase 2)');
    expect(outcome.evidence).toEqual([]);
  });
});

describe('summarize', () => {
  it('cuenta cada estado y calcula los puntos comprobables', () => {
    const summary = summarize([
      result('pass'),
      result('pass'),
      result('warn'),
      result('fail'),
      result('no_aplica_fase_1'),
      result('no_aplica_fase_1'),
    ]);

    expect(summary).toEqual({ total: 6, comprobables: 4, pass: 2, warn: 1, fail: 1, notApplicable: 2 });
  });

  it('un punto no aplicable nunca cuenta como aprobado', () => {
    const summary = summarize([result('no_aplica_fase_1'), result('no_aplica_fase_1')]);

    expect(summary.pass).toBe(0);
    expect(summary.comprobables).toBe(0);
    expect(summary.notApplicable).toBe(2);
  });

  it('devuelve ceros cuando no hay puntos', () => {
    expect(summarize([])).toEqual({ total: 0, comprobables: 0, pass: 0, warn: 0, fail: 0, notApplicable: 0 });
  });
});

describe('exitCodeFor', () => {
  it('devuelve 1 solo cuando hay algún fail', () => {
    expect(exitCodeFor(summarize([result('pass'), result('fail')]))).toBe(1);
  });

  it.each([
    ['solo avisos', [result('pass'), result('warn')]],
    ['solo puntos no aplicables', [result('no_aplica_fase_1')]],
    ['ningún punto', []],
  ])('devuelve 0 con %s', (_name, results) => {
    expect(exitCodeFor(summarize(results))).toBe(0);
  });
});
