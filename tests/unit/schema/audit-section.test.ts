import { describe, expect, it } from 'vitest';
import { formatPath } from '../../../src/load/format-issues.js';
import { validateStructure } from '../../../src/schema/definition.js';
import { checkAuditSection } from '../../../src/schema/rules/audit-section.js';
import { definitionWith, validDefinition } from '../../helpers/definition-factory.js';

const customPoint = {
  id: 'faq-enlazada',
  title: 'FAQ enlazada',
  severity: 'fail',
  recommendation: 'Añade el enlace a la FAQ.',
  checks: [
    { kind: 'file-exists', file: 'llms.txt' },
    { kind: 'text-contains', file: 'llms.txt', text: '/faq' },
    { kind: 'jsonld-type', type_name: 'Product', min_count: 2 },
  ],
};
const validAudit = {
  overrides: [{ id: 'llms-txt', severity: 'warn' }, { id: 'robots-sitemap', enabled: false }],
  points: [customPoint],
};

const withAudit = (audit: unknown) => definitionWith([['audit'], audit]);
const structuralPaths = (raw: unknown): string[] => {
  const result = validateStructure(raw);
  return result.ok ? [] : result.issues.map((issue) => formatPath(issue.path));
};
const ruleIssues = (raw: unknown) =>
  checkAuditSection(raw).map((issue) => ({ path: formatPath(issue.path), message: issue.message }));

describe('esquema de la sección audit', () => {
  it('acepta overrides y puntos propios con los tres tipos de comprobación', () => {
    expect(validateStructure(withAudit(validAudit)).ok).toBe(true);
  });

  it('acepta una definición sin sección audit', () => {
    expect(validateStructure(validDefinition()).ok).toBe(true);
  });

  it.each([
    ['un tipo de comprobación desconocido', { points: [{ ...customPoint, checks: [{ kind: 'run-script', file: 'llms.txt' }] }] }, 'audit.points[0].checks[0]'],
    ['un punto propio sin comprobaciones', { points: [{ ...customPoint, checks: [] }] }, 'audit.points[0].checks'],
    ['un fichero fuera de los cuatro generados', { points: [{ ...customPoint, checks: [{ kind: 'file-exists', file: '../../etc/passwd' }] }] }, 'audit.points[0].checks[0].file'],
    ['un texto con salto de línea', { points: [{ ...customPoint, checks: [{ kind: 'text-contains', file: 'llms.txt', text: 'a\nb' }] }] }, 'audit.points[0].checks[0].text'],
    ['un id con formato inválido', { points: [{ ...customPoint, id: 'Faq enlazada' }] }, 'audit.points[0].id'],
    ['una clave desconocida en un punto', { points: [{ ...customPoint, extra: 1 }] }, 'audit.points[0].extra'],
    ['una severidad inválida', { overrides: [{ id: 'llms-txt', severity: 'critica' }] }, 'audit.overrides[0].severity'],
    ['min_count fuera de rango', { points: [{ ...customPoint, checks: [{ kind: 'jsonld-type', type_name: 'Product', min_count: 0 }] }] }, 'audit.points[0].checks[0].min_count'],
  ])('rechaza %s señalando la ruta', (_name, audit, pathPrefix) => {
    expect(structuralPaths(withAudit(audit)).some((path) => path.startsWith(pathPrefix))).toBe(true);
  });
});

describe('checkAuditSection', () => {
  it('no reporta nada sin sección audit ni con una sección válida', () => {
    expect(ruleIssues(validDefinition())).toEqual([]);
    expect(ruleIssues(withAudit(validAudit))).toEqual([]);
  });

  it('reporta un id desconocido en overrides y lista los válidos', () => {
    const issues = ruleIssues(withAudit({ overrides: [{ id: 'inventado', enabled: false }] }));

    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('audit.overrides[0].id');
    expect(issues[0]?.message).toContain('id desconocido «inventado»');
    expect(issues[0]?.message).toContain('llms-txt');
  });

  it('reporta un id repetido en overrides señalando el segundo', () => {
    const issues = ruleIssues(
      withAudit({ overrides: [{ id: 'llms-txt', enabled: false }, { id: 'llms-txt', severity: 'warn' }] }),
    );

    expect(issues.map((issue) => issue.path)).toEqual(['audit.overrides[1].id']);
    expect(issues[0]?.message).toContain('duplicado');
  });

  it('reporta un id repetido entre puntos propios', () => {
    const issues = ruleIssues(withAudit({ points: [customPoint, customPoint] }));

    expect(issues.map((issue) => issue.path)).toEqual(['audit.points[1].id']);
  });

  it('reporta un punto propio que usa el id de uno por defecto', () => {
    const issues = ruleIssues(withAudit({ points: [{ ...customPoint, id: 'llms-txt' }] }));

    expect(issues.map((issue) => issue.path)).toEqual(['audit.points[0].id']);
    expect(issues[0]?.message).toContain('punto por defecto');
  });

  it('reporta un cambio de severidad sobre un punto no aplicable en la fase 1', () => {
    const issues = ruleIssues(withAudit({ overrides: [{ id: 'programmatic-interfaces', severity: 'warn' }] }));

    expect(issues.map((issue) => issue.path)).toEqual(['audit.overrides[0].severity']);
    expect(issues[0]?.message).toContain('solo se puede desactivar');
  });

  it('permite desactivar un punto no aplicable', () => {
    expect(ruleIssues(withAudit({ overrides: [{ id: 'delegated-payment-identity', enabled: false }] }))).toEqual([]);
  });

  it('reporta un override que no indica enabled ni severity', () => {
    const issues = ruleIssues(withAudit({ overrides: [{ id: 'llms-txt' }] }));

    expect(issues.map((issue) => issue.path)).toEqual(['audit.overrides[0]']);
    expect(issues[0]?.message).toContain('enabled o severity');
  });

  it.each(['texto', null, { audit: 5 }, { audit: { overrides: 'x', points: 3 } }])(
    'no lanza con una entrada mal formada: %j',
    (raw) => {
      expect(ruleIssues(raw)).toEqual([]);
    },
  );
});
