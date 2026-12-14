import { describe, expect, it } from 'vitest';
import { DEFAULT_POINTS } from '../../../src/audit/default-points.js';
import { evaluatePoint } from '../../../src/audit/evaluate.js';
import { buildReport, renderJsonReport, renderTextReport } from '../../../src/audit/report.js';
import { goldenBundle, withFile } from '../../helpers/audit-bundle.js';

const golden = await goldenBundle();
const goldenReport = buildReport(DEFAULT_POINTS.map((point) => evaluatePoint(point, golden)));
const brokenReport = buildReport(
  DEFAULT_POINTS.map((point) => evaluatePoint(point, withFile(golden, 'llms.txt', ''))),
);
const SUMMARY_LINE =
  'Resumen: 6 de 6 comprobables aprobados | 0 avisos | 0 fallos | 2 no aplican en fase 1';

describe('buildReport', () => {
  it('resume los puntos y declara que la lista es un supuesto propio', () => {
    expect(goldenReport.pointsSource).toBe('supuesto-propio');
    expect(goldenReport.summary).toEqual({
      total: 8, comprobables: 6, pass: 6, warn: 0, fail: 0, notApplicable: 2,
    });
  });

  it('conserva los puntos desactivados y los avisos de la definición', () => {
    const report = buildReport([], { disabledPoints: ['llms-txt'], definitionWarnings: ['aviso uno'] });

    expect(report.disabledPoints).toEqual(['llms-txt']);
    expect(report.definitionWarnings).toEqual(['aviso uno']);
  });
});

describe('renderTextReport', () => {
  const lines = renderTextReport(goldenReport, './salida');

  it('empieza por la carpeta y avisa de que la lista de puntos es un supuesto propio', () => {
    expect(lines[0]).toBe('b2a audit — carpeta: ./salida');
    expect(lines[1]).toContain('supuesto propio');
  });

  it('etiqueta cada punto y los numera en orden', () => {
    expect(lines.filter((line) => line.startsWith('[PASS]'))).toHaveLength(6);
    expect(lines.filter((line) => line.startsWith('[NO APLICA FASE 1]'))).toHaveLength(2);
    expect(lines.find((line) => line.startsWith('[PASS]'))).toMatch(
      /^\[PASS\]\s+1\. Datos del negocio \(business-identity\)$/,
    );
  });

  it('incluye la evidencia de los puntos aprobados', () => {
    expect(lines).toContain('      evidencia: name: «Tienda Sintética Demo»');
  });

  it('los puntos no aplicables explican el motivo y no se muestran como aprobados', () => {
    const index = lines.findIndex((line) => line.startsWith('[NO APLICA FASE 1]') && line.includes('7.'));

    expect(index).toBeGreaterThan(-1);
    expect(lines[index + 1]).toMatch(/^ {6}motivo: requiere un servidor mock/);
  });

  it('termina con el resumen de puntos comprobables', () => {
    expect(lines.at(-1)).toBe(SUMMARY_LINE);
  });

  it('un punto que falla muestra el problema y la recomendación', () => {
    const text = renderTextReport(brokenReport, '.').join('\n');

    expect(text).toContain('[FALLO]');
    expect(text).toContain('problema: falta el resumen en un bloque "> "');
    expect(text).toContain('recomendación: Empieza llms.txt con un encabezado');
    expect(text).toContain('4 de 6 comprobables aprobados | 0 avisos | 2 fallos');
  });

  it('lista los puntos desactivados y los avisos de la definición cuando existen', () => {
    const report = buildReport([], { disabledPoints: ['llms-txt'], definitionWarnings: ['checkout.idempotency: sin clave'] });

    const text = renderTextReport(report, '.').join('\n');

    expect(text).toContain('Puntos desactivados: llms-txt');
    expect(text).toContain('aviso de la definición: checkout.idempotency: sin clave');
  });
});

describe('renderJsonReport', () => {
  it('es JSON válido con la forma documentada', () => {
    const parsed = JSON.parse(renderJsonReport(goldenReport));

    expect(parsed.formatVersion).toBe(1);
    expect(parsed.pointsSource).toBe('supuesto-propio');
    expect(parsed.points).toHaveLength(8);
    expect(parsed.summary).toEqual({
      total: 8, comprobables: 6, pass: 6, warn: 0, fail: 0, no_aplica_fase_1: 2,
    });
    expect(parsed.points[6]).toMatchObject({ id: 'programmatic-interfaces', status: 'no_aplica_fase_1' });
    expect(parsed.points[6].reason).toContain('fase 2');
    expect(parsed.disabledPoints).toEqual([]);
    expect(parsed.definitionWarnings).toEqual([]);
  });

  it('es idéntico en dos ejecuciones y no contiene fechas', () => {
    const text = renderJsonReport(goldenReport);

    expect(renderJsonReport(goldenReport)).toBe(text);
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
