import { describe, expect, it } from 'vitest';
import { BUILTIN_POINT_IDS, NOT_APPLICABLE_POINT_IDS } from '../../../src/audit/builtin-ids.js';
import { DEFAULT_POINTS } from '../../../src/audit/default-points.js';
import { evaluatePoint } from '../../../src/audit/evaluate.js';
import type { ArtifactBundle } from '../../../src/audit/types.js';
import { goldenBundle, replaceInFile, withFile, withoutFile } from '../../helpers/audit-bundle.js';

const golden = await goldenBundle();
const JSONLD = 'structured-data.jsonld';

function audit(id: string, bundle: ArtifactBundle = golden) {
  const point = DEFAULT_POINTS.find((candidate) => candidate.id === id);
  if (point === undefined) {
    throw new Error(`no existe el punto ${id}`);
  }
  return evaluatePoint(point, bundle);
}

function expectFailure(id: string, bundle: ArtifactBundle, fragment: string): void {
  const result = audit(id, bundle);
  expect(result.status).toBe('fail');
  expect(result.problems.join('\n')).toContain(fragment);
}

describe('DEFAULT_POINTS', () => {
  it('son los 8 puntos acordados, en orden', () => {
    expect(DEFAULT_POINTS.map((point) => point.id)).toEqual([...BUILTIN_POINT_IDS]);
  });

  it('los puntos con motivo de no aplicabilidad son exactamente NOT_APPLICABLE_POINT_IDS', () => {
    const notApplicable = DEFAULT_POINTS.filter((point) => point.notApplicableReason !== undefined).map(
      (point) => point.id,
    );

    expect(notApplicable).toEqual([...NOT_APPLICABLE_POINT_IDS]);
  });

  it('con los ficheros esperados: 6 aprobados y 2 no aplicables en la fase 1', () => {
    const statuses = DEFAULT_POINTS.map((point) => evaluatePoint(point, golden).status);

    expect(statuses).toEqual([
      'pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'no_aplica_fase_1', 'no_aplica_fase_1',
    ]);
  });

  it('cada punto aprobado aporta evidencia y ninguno aporta problemas', () => {
    for (const point of DEFAULT_POINTS.slice(0, 6)) {
      const result = evaluatePoint(point, golden);
      expect(result.evidence.length, point.id).toBeGreaterThan(0);
      expect(result.problems, point.id).toEqual([]);
    }
  });

  it('los puntos no aplicables explican por qué y qué fase los cubre', () => {
    expect(audit('programmatic-interfaces').reason).toContain('fase 2');
    expect(audit('delegated-payment-identity').reason).toContain('fases 2 y 3');
  });
});

describe('business-identity', () => {
  it.each([
    ['no hay nodo de negocio', replaceInFile(golden, JSONLD, '"@type": "OnlineStore"', '"@type": "Thing"'), 'OnlineStore, Store u Organization'],
    ['la url no es https', replaceInFile(golden, JSONLD, '"url": "https://tienda.example.com",', '"url": "http://tienda.example.com",'), 'url https'],
    ['falta el contacto', replaceInFile(golden, JSONLD, '"email": "contacto@tienda.example.com"', '"correo": "x"'), 'email o telephone'],
    ['falta el JSON-LD', withoutFile(golden, JSONLD), 'falta el fichero structured-data.jsonld'],
    ['el JSON-LD no es JSON', withFile(golden, JSONLD, '{ no es json'), 'no es JSON válido'],
  ])('falla cuando %s', (_name, bundle, fragment) => {
    expectFailure('business-identity', bundle, fragment);
  });
});

describe('product-offer', () => {
  it.each([
    ['availability es el valor corto', replaceInFile(golden, JSONLD, '"availability": "https://schema.org/InStock"', '"availability": "InStock"'), 'https://schema.org/InStock'],
    ['no hay ningún Product', replaceInFile(golden, JSONLD, '"@type": "Product"', '"@type": "Thing"', { all: true }), 'ningún nodo Product'],
    ['un producto no tiene oferta', replaceInFile(golden, JSONLD, '"offers": {', '"ofertas": {'), 'ninguna oferta'],
  ])('falla cuando %s', (_name, bundle, fragment) => {
    expectFailure('product-offer', bundle, fragment);
  });

  it('acepta http://schema.org con una nota que recomienda https', () => {
    const bundle = replaceInFile(golden, JSONLD, '"availability": "https://schema.org/InStock"', '"availability": "http://schema.org/InStock"');

    const result = audit('product-offer', bundle);

    expect(result.status).toBe('pass');
    expect(result.evidence.join('\n')).toContain('se acepta http://');
  });
});

describe('price-currency-tax', () => {
  it.each([
    ['el precio tiene tres decimales', replaceInFile(golden, JSONLD, '"price": "49.90",', '"price": "49.999",'), 'precio'],
    ['la moneda no es ISO 4217', replaceInFile(golden, JSONLD, '"priceCurrency": "EUR",', '"priceCurrency": "eur",'), 'moneda'],
    ['hay dos monedas distintas', replaceInFile(golden, JSONLD, '"priceCurrency": "EUR",', '"priceCurrency": "USD",'), 'monedas distintas'],
    ['valueAddedTaxIncluded no es booleano', replaceInFile(golden, JSONLD, '"valueAddedTaxIncluded": true', '"valueAddedTaxIncluded": "sí"'), 'valueAddedTaxIncluded'],
  ])('falla cuando %s', (_name, bundle, fragment) => {
    expectFailure('price-currency-tax', bundle, fragment);
  });
});

describe('return-shipping-policies', () => {
  const policiesWithoutShipping = replaceInFile(
    golden,
    'llms.txt',
    '- [Política de envíos](https://tienda.example.com/envios): Envío en 2-4 días laborables.\n',
    '',
  );

  it.each([
    ['falta la política de devolución en la oferta', replaceInFile(golden, JSONLD, '"hasMerchantReturnPolicy": {', '"devoluciones": {'), 'hasMerchantReturnPolicy'],
    ['llms.txt no enlaza la devolución', replaceInFile(golden, 'llms.txt', 'https://tienda.example.com/devoluciones', 'https://tienda.example.com/otra', { all: true }), 'no enlaza la política de devoluciones'],
    ['la sección de políticas enlaza solo una', policiesWithoutShipping, 'sección de políticas'],
    ['falta llms.txt', withoutFile(golden, 'llms.txt'), 'falta el fichero llms.txt'],
  ])('falla cuando %s', (_name, bundle, fragment) => {
    expectFailure('return-shipping-policies', bundle, fragment);
  });
});

describe('llms-txt', () => {
  const withoutProductLinks = replaceInFile(
    replaceInFile(golden, 'llms.txt', 'https://tienda.example.com/productos/demo-001', 'https://tienda.example.com/productos/otro-1'),
    'llms.txt',
    'https://tienda.example.com/productos/demo-002',
    'https://tienda.example.com/productos/otro-2',
  );

  it.each([
    ['falta llms.txt', withoutFile(golden, 'llms.txt'), 'falta el fichero llms.txt'],
    ['no empieza por un encabezado', replaceInFile(golden, 'llms.txt', '# Tienda Sintética Demo', 'Tienda Sintética Demo'), 'encabezado'],
    ['no hay resumen', replaceInFile(golden, 'llms.txt', '> Comercio ficticio', 'Comercio ficticio'), 'resumen'],
    ['no enlaza ningún producto del JSON-LD', withoutProductLinks, 'ningún producto'],
    ['no hay ninguna sección con enlaces', withFile(golden, 'llms.txt', '# Tienda\n\n> Resumen.\n'), 'sección'],
  ])('falla cuando %s', (_name, bundle, fragment) => {
    expectFailure('llms-txt', bundle, fragment);
  });
});

describe('robots-sitemap', () => {
  const withoutAiAgents = ['GPTBot', 'ClaudeBot', 'PerplexityBot'].reduce(
    (bundle, agent, index) => replaceInFile(bundle, 'robots.txt', agent, `OtroBot${index}`, { all: true }),
    golden,
  );

  it.each([
    ['falta robots.txt', withoutFile(golden, 'robots.txt'), 'falta el fichero robots.txt'],
    ['robots.txt solo tiene el grupo comodín', withFile(golden, 'robots.txt', 'User-agent: *\nAllow: /\n\nSitemap: https://tienda.example.com/sitemap.xml\n'), 'ningún agente concreto'],
    ['robots.txt no tiene línea Sitemap', replaceInFile(golden, 'robots.txt', 'Sitemap: https://tienda.example.com/sitemap.xml\n', ''), 'Sitemap'],
    ['falta sitemap.xml', withoutFile(golden, 'sitemap.xml'), 'falta el fichero sitemap.xml'],
    ['el sitemap no tiene <loc>', withFile(golden, 'sitemap.xml', '<urlset xmlns="x"></urlset>\n'), '<loc>'],
    ['el sitemap usa otro host que el JSON-LD', replaceInFile(golden, 'sitemap.xml', 'https://tienda.example.com/', 'https://otra.example.com/', { all: true }), 'host'],
  ])('falla cuando %s', (_name, bundle, fragment) => {
    expectFailure('robots-sitemap', bundle, fragment);
  });

  it('acepta agentes propios que no están en la lista conocida y lo anota', () => {
    const result = audit('robots-sitemap', withoutAiAgents);

    expect(result.status).toBe('pass');
    expect(result.evidence.join('\n')).toContain('no figuran en la lista de agentes de IA conocidos');
  });
});
