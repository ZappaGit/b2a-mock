import { ARTIFACT_FILE_NAMES, type ArtifactFileName } from '../../build/artifact-names.js';
import { isRecord, type UnknownRecord } from '../../schema/rules/safe-read.js';
import type { ArtifactBundle, CheckOutcome } from '../types.js';

export const pass = (message: string): CheckOutcome => ({ passed: true, message });
export const fail = (message: string): CheckOutcome => ({ passed: false, message });
export const missingFile = (name: ArtifactFileName): CheckOutcome => fail(`falta el fichero ${name}`);

/** Tipos de schema.org que cuentan como «el negocio» en el JSON-LD. */
export const BUSINESS_TYPES = ['OnlineStore', 'Store', 'Organization'] as const;
export const BUSINESS_TYPES_TEXT = new Intl.ListFormat('es', { type: 'disjunction' }).format(BUSINESS_TYPES);

export type JsonNode = UnknownRecord;

type JsonLdLoad =
  | { readonly ok: true; readonly nodes: readonly JsonNode[] }
  | { readonly ok: false; readonly outcome: CheckOutcome };

export function asNodes(value: unknown): JsonNode[] {
  if (Array.isArray(value)) {
    return value.filter(isRecord);
  }
  return isRecord(value) ? [value] : [];
}

export const asText = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

export const isHttpsUrl = (value: unknown): boolean =>
  typeof value === 'string' && URL.parse(value)?.protocol === 'https:';

function typesOf(node: JsonNode): string[] {
  const type = node['@type'];
  if (typeof type === 'string') {
    return [type];
  }
  return Array.isArray(type) ? type.filter((item): item is string => typeof item === 'string') : [];
}

export function nodesOfType(nodes: readonly JsonNode[], ...types: readonly string[]): JsonNode[] {
  return nodes.filter((node) => typesOf(node).some((type) => types.includes(type)));
}

export function loadJsonLd(bundle: ArtifactBundle): JsonLdLoad {
  const name = ARTIFACT_FILE_NAMES.jsonLd;
  const text = bundle.files[name];
  if (text === undefined) {
    return { ok: false, outcome: missingFile(name) };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    // El mensaje de JSON.parse repite un fragmento del contenido: no se reenvía a la salida.
    return { ok: false, outcome: fail(`${name} no es JSON válido`) };
  }
  if (Array.isArray(parsed)) {
    return { ok: true, nodes: asNodes(parsed) };
  }
  if (!isRecord(parsed)) {
    return { ok: false, outcome: fail(`${name} debe contener un objeto o un array JSON-LD`) };
  }
  const graph = parsed['@graph'];
  return { ok: true, nodes: graph === undefined ? [parsed] : asNodes(graph) };
}

/** Ejecuta una comprobación sobre los nodos del JSON-LD, o informa de por qué no se puede leer. */
export function withJsonLd(
  bundle: ArtifactBundle,
  check: (nodes: readonly JsonNode[]) => readonly CheckOutcome[],
): readonly CheckOutcome[] {
  const loaded = loadJsonLd(bundle);
  return loaded.ok ? check(loaded.nodes) : [loaded.outcome];
}

/** Nodos del JSON-LD, o ninguno si no se puede leer: ya lo señala la comprobación del propio JSON-LD. */
export function jsonLdNodes(bundle: ArtifactBundle): readonly JsonNode[] {
  const loaded = loadJsonLd(bundle);
  return loaded.ok ? loaded.nodes : [];
}

/** Ejecuta una comprobación sobre el texto de un fichero generado, o informa de que falta. */
export function withArtifactText(
  bundle: ArtifactBundle,
  name: ArtifactFileName,
  check: (text: string) => readonly CheckOutcome[],
): readonly CheckOutcome[] {
  const text = bundle.files[name];
  return text === undefined ? [missingFile(name)] : check(text);
}

export function offersOf(nodes: readonly JsonNode[]): JsonNode[] {
  return nodesOfType(nodes, 'Product').flatMap((product) => asNodes(product['offers']));
}

export interface LlmsSection {
  readonly title: string;
  readonly urls: readonly string[];
}

export interface LlmsDocument {
  readonly title: string | undefined;
  readonly hasSummary: boolean;
  readonly sections: readonly LlmsSection[];
  readonly urls: readonly string[];
}

/**
 * La URL no admite `]`, `[` ni `(`: así cada candidato `](` se descarta en tiempo constante y el análisis es
 * lineal. Con `[^)\s]+` una línea hostil de 1 MiB con miles de `](http://` tardaba más de un minuto.
 */
const LLMS_LINK = /^- \[.+?\]\((https?:\/\/[^)\s\][(]+)\)/;

export function parseLlmsTxt(text: string): LlmsDocument {
  const lines = text.split('\n');
  const firstContent = lines.find((line) => line.trim() !== '');
  const sections: { title: string; urls: string[] }[] = [];
  for (const line of lines) {
    if (line.startsWith('## ')) {
      sections.push({ title: line.slice(3).trim(), urls: [] });
    }
    const url = LLMS_LINK.exec(line)?.[1];
    if (url !== undefined) {
      sections.at(-1)?.urls.push(url);
    }
  }
  return {
    title: firstContent?.startsWith('# ') ? firstContent.slice(2).trim() : undefined,
    hasSummary: lines.some((line) => line.startsWith('> ')),
    sections,
    urls: sections.flatMap((section) => section.urls),
  };
}

export interface RobotsDocument {
  readonly userAgents: readonly string[];
  readonly sitemaps: readonly string[];
}

const ROBOTS_DIRECTIVE = /^(user-agent|sitemap):\s*(\S+)/i;

export function parseRobots(text: string): RobotsDocument {
  const directives = text.split('\n').flatMap((line) => {
    const match = ROBOTS_DIRECTIVE.exec(line.trim());
    return match?.[1] === undefined || match[2] === undefined
      ? []
      : [{ name: match[1].toLowerCase(), value: match[2] }];
  });
  const valuesOf = (name: string): string[] =>
    directives.filter((directive) => directive.name === name).map((directive) => directive.value);
  return { userAgents: valuesOf('user-agent'), sitemaps: valuesOf('sitemap') };
}

export interface SitemapDocument {
  readonly hasUrlset: boolean;
  readonly locations: readonly string[];
}

const XML_ENTITIES: readonly (readonly [string, string])[] = [
  ['&lt;', '<'],
  ['&gt;', '>'],
  ['&quot;', '"'],
  ['&apos;', "'"],
  ['&amp;', '&'],
];

const unescapeXml = (text: string): string =>
  XML_ENTITIES.reduce((result, [entity, char]) => result.replaceAll(entity, char), text);

export function parseSitemap(text: string): SitemapDocument {
  const locations = [...text.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => unescapeXml(match[1] ?? ''));
  return { hasUrlset: /<urlset[\s>]/.test(text), locations };
}

/** Host del negocio según el JSON-LD, si se puede leer. */
export function businessHost(bundle: ArtifactBundle): string | undefined {
  const url = nodesOfType(jsonLdNodes(bundle), ...BUSINESS_TYPES)[0]?.['url'];
  return typeof url === 'string' ? URL.parse(url)?.host : undefined;
}
