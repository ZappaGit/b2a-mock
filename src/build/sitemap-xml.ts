import type { Definition } from '../schema/definition.js';
import { escapeXml } from './sanitize.js';

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';
const SITEMAP_NAMESPACE = 'http://www.sitemaps.org/schemas/sitemap/0.9';

/** Forma canónica de la URL: así `https://x.example.com` y `https://x.example.com/` cuentan como una sola. */
const canonicalUrl = (url: string): string => (URL.canParse(url) ? new URL(url).href : url);

function collectUrls(definition: Definition): string[] {
  const urls = [
    definition.business.url,
    ...definition.products.map((product) => product.url),
    definition.policies.return.url,
    definition.policies.shipping.url,
  ];
  return [...new Set(urls.map(canonicalUrl))];
}

function urlEntry(url: string): string[] {
  return ['  <url>', `    <loc>${escapeXml(url)}</loc>`, '  </url>'];
}

export function buildSitemapXml(definition: Definition): string {
  const lines = [
    XML_DECLARATION,
    `<urlset xmlns="${SITEMAP_NAMESPACE}">`,
    ...collectUrls(definition).flatMap(urlEntry),
    '</urlset>',
  ];
  return `${lines.join('\n')}\n`;
}
