import { describe, expect, it } from 'vitest';
import { buildJsonLd } from '../../../src/build/jsonld.js';
import { buildLlmsTxt } from '../../../src/build/llms-txt.js';
import { buildRobotsTxt } from '../../../src/build/robots-txt.js';
import { buildSitemapXml } from '../../../src/build/sitemap-xml.js';
import type { Definition, Product } from '../../../src/schema/definition.js';
import { loadValidDefinition, readExpected as expected } from '../../helpers/fixtures.js';

const definition = await loadValidDefinition();

const withBusinessName = (name: string): Definition => ({
  ...definition,
  business: { ...definition.business, name },
});

const withFirstProduct = (patch: Partial<Product>): Definition => ({
  ...definition,
  products: definition.products.map((product, index) => (index === 0 ? { ...product, ...patch } : product)),
});

describe('buildJsonLd', () => {
  it('coincide con el fichero esperado escrito a mano', async () => {
    expect(buildJsonLd(definition)).toBe(await expected('structured-data.jsonld'));
  });

  it('contiene el negocio y cada producto con su oferta', () => {
    const graph = JSON.parse(buildJsonLd(definition))['@graph'];

    expect(graph.map((node: { '@type': string }) => node['@type'])).toEqual([
      'OnlineStore',
      'Product',
      'Product',
    ]);
    expect(graph[1].offers.availability).toBe('https://schema.org/InStock');
    expect(graph[2].offers.price).toBe('29.00');
  });

  it('serializa un nombre hostil sin romper el JSON ni cerrar un script', () => {
    const hostile = '</script><script>alert(1)</script>\n"x"';

    const text = buildJsonLd(withBusinessName(hostile));

    expect(text).not.toContain('</script>');
    expect(JSON.parse(text)['@graph'][0].name).toBe(hostile);
  });

  it('marca la devolución como no permitida y omite los días cuando son 0', () => {
    const noReturns: Definition = {
      ...definition,
      policies: { ...definition.policies, return: { ...definition.policies.return, days: 0 } },
    };

    const policy = JSON.parse(buildJsonLd(noReturns))['@graph'][1].offers.hasMerchantReturnPolicy;

    expect(policy.returnPolicyCategory).toBe('https://schema.org/MerchantReturnNotPermitted');
    expect(policy).not.toHaveProperty('merchantReturnDays');
  });

  it('no incluye fechas ni identificadores aleatorios', () => {
    expect(buildJsonLd(definition)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});

describe('buildLlmsTxt', () => {
  it('coincide con el fichero esperado escrito a mano', async () => {
    expect(buildLlmsTxt(definition)).toBe(await expected('llms.txt'));
  });

  it('un nombre con saltos de línea no añade encabezados ni líneas nuevas', () => {
    const text = buildLlmsTxt(withBusinessName('Mi tienda\n# Inyección\n## Otra'));

    const headings = text.split('\n').filter((line) => /^#{1,6} /.test(line));

    expect(headings).toHaveLength(4);
    expect(text.split('\n')[0]).toContain('Mi tienda # Inyección ## Otra');
  });

  it('escapa corchetes y paréntesis en el texto de los enlaces', () => {
    const text = buildLlmsTxt(withFirstProduct({ name: 'A [B](http://evil)' }));

    expect(text).toContain(
      '- [A \\[B\\]\\(http://evil\\)](https://tienda.example.com/productos/demo-001)',
    );
  });
});

describe('buildRobotsTxt', () => {
  it('coincide con el fichero esperado escrito a mano', async () => {
    expect(buildRobotsTxt(definition)).toBe(await expected('robots.txt'));
  });

  it('prohíbe todo el sitio a cada agente cuando la política es disallow', () => {
    const text = buildRobotsTxt({
      ...definition,
      agent_access: { policy: 'disallow', agents: ['GPTBot'] },
    });

    expect(text).toContain('User-agent: GPTBot\nDisallow: /\n');
    expect(text).not.toContain('Allow:');
  });

  it('usa los agentes por defecto cuando falta agent_access', () => {
    const text = buildRobotsTxt({ ...definition, agent_access: undefined });

    expect(text).toContain('User-agent: GPTBot');
    expect(text).toContain('User-agent: ClaudeBot');
    expect(text).toContain('User-agent: PerplexityBot');
    expect(text).not.toContain('Disallow:');
  });

  it.each([
    [{ policy: 'allow' as const, agents: ['GPTBot\nDisallow: /'] }, /agente/],
    [{ policy: 'allow' as const, disallow_paths: ['/a b'] }, /ruta/],
  ])('rechaza valores que inyectarían directivas: %j', (access, message) => {
    expect(() => buildRobotsTxt({ ...definition, agent_access: access })).toThrow(message);
  });
});

describe('buildSitemapXml', () => {
  it('coincide con el fichero esperado escrito a mano', async () => {
    expect(buildSitemapXml(definition)).toBe(await expected('sitemap.xml'));
  });

  it('escapa los ampersands de las URL', () => {
    const text = buildSitemapXml(withFirstProduct({ url: 'https://tienda.example.com/p?a=1&b=2' }));

    expect(text).toContain('<loc>https://tienda.example.com/p?a=1&amp;b=2</loc>');
  });

  it('no repite una URL que aparece dos veces', () => {
    const text = buildSitemapXml(withFirstProduct({ url: 'https://tienda.example.com/devoluciones' }));

    expect(text.match(/<loc>https:\/\/tienda\.example\.com\/devoluciones<\/loc>/g)).toHaveLength(1);
  });

  it('no repite el origen del negocio aunque otra URL lo escriba sin la barra final', () => {
    const text = buildSitemapXml(withFirstProduct({ url: 'https://tienda.example.com' }));

    expect(text.match(/<loc>https:\/\/tienda\.example\.com\/?<\/loc>/g)).toHaveLength(1);
  });
});
