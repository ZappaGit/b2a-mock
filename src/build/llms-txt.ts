import type { Definition, Product } from '../schema/definition.js';
import { ARTIFACT_FILE_NAMES } from './artifact-names.js';
import { businessOrigin, formatAmount } from './definition-values.js';
import { escapeMarkdownText, singleLine } from './sanitize.js';

const SYNTHETIC_NOTICE =
  'Datos sintéticos: este sitio es una simulación para pruebas de agentes y no vende productos reales.';
const STRUCTURED_DATA_NOTE = 'Descripción legible por máquina del negocio y sus productos.';
const URL_CHARACTER_ESCAPES: Readonly<Record<string, string>> = { '(': '%28', ')': '%29', ' ': '%20' };

const text = (value: string): string => escapeMarkdownText(singleLine(value));
const linkTarget = (url: string): string => url.replace(/[() ]/g, (char) => URL_CHARACTER_ESCAPES[char] ?? char);

function link(label: string, url: string, note: string): string {
  return `- [${text(label)}](${linkTarget(url)}): ${note}`;
}

function productLine(product: Product): string {
  const availability = product.availability.split('/').at(-1) ?? product.availability;
  const price = `${formatAmount(product.price.amount)} ${product.price.currency}`;
  const note = `${text(product.description)} Precio: ${price}. Disponibilidad: ${availability}.`;
  return link(product.name, product.url, note);
}

export function buildLlmsTxt(definition: Definition): string {
  const { business, policies } = definition;
  const lines = [
    `# ${text(business.name)}`,
    '',
    `> ${text(business.description)}`,
    '',
    SYNTHETIC_NOTICE,
    '',
    '## Productos',
    '',
    ...definition.products.map(productLine),
    '',
    '## Políticas',
    '',
    link('Política de devoluciones', policies.return.url, text(policies.return.summary)),
    link('Política de envíos', policies.shipping.url, text(policies.shipping.summary)),
    '',
    '## Optional',
    '',
    `- [Datos estructurados (JSON-LD)](${businessOrigin(definition)}/${ARTIFACT_FILE_NAMES.jsonLd}): ${STRUCTURED_DATA_NOTE}`,
  ];
  return `${lines.join('\n')}\n`;
}
