import { ARTIFACT_FILE_NAMES } from '../../build/artifact-names.js';
import { DEFAULT_AI_AGENTS } from '../../build/robots-txt.js';
import {
  asNodes,
  businessHost,
  fail,
  isHttpsUrl,
  jsonLdNodes,
  loadJsonLd,
  nodesOfType,
  offersOf,
  parseLlmsTxt,
  parseRobots,
  parseSitemap,
  pass,
  withArtifactText,
  withJsonLd,
  type JsonNode,
} from '../checks/artifacts.js';
import type { ArtifactBundle, AuditPoint, Check, CheckOutcome } from '../types.js';

const { llmsTxt: LLMS, robotsTxt: ROBOTS, sitemapXml: SITEMAP } = ARTIFACT_FILE_NAMES;

/** SUPUESTO propio: tokens de agentes y rastreadores de IA habituales; no es una lista verificada. */
const KNOWN_AI_AGENTS: readonly string[] = [
  ...DEFAULT_AI_AGENTS,
  'ChatGPT-User', 'OAI-SearchBot', 'Claude-User', 'Claude-SearchBot', 'anthropic-ai',
  'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'CCBot',
].map((agent) => agent.toLowerCase());

const MIN_POLICY_LINKS = 2;

function offerLabel(offer: JsonNode): string {
  return typeof offer['url'] === 'string' ? offer['url'] : 'oferta';
}

function offerPolicyOutcomes(offer: JsonNode): CheckOutcome[] {
  const label = offerLabel(offer);
  const returnPolicy = asNodes(offer['hasMerchantReturnPolicy'])[0];
  const shipping = asNodes(offer['shippingDetails'])[0];
  const returnOk =
    typeof returnPolicy?.['returnPolicyCategory'] === 'string' &&
    isHttpsUrl(returnPolicy['merchantReturnLink']);
  const shippingOk =
    asNodes(shipping?.['shippingRate']).length > 0 &&
    asNodes(shipping?.['shippingDestination']).length > 0;
  return [
    returnOk
      ? pass(`${label}: hasMerchantReturnPolicy con enlace`)
      : fail(`${label}: falta hasMerchantReturnPolicy con returnPolicyCategory y merchantReturnLink https`),
    shippingOk
      ? pass(`${label}: shippingDetails con tarifa y destino`)
      : fail(`${label}: falta shippingDetails con shippingRate y shippingDestination`),
  ];
}

const checkOfferPolicies: Check = (bundle) =>
  withJsonLd(bundle, (nodes) => {
    const offers = offersOf(nodes);
    return offers.length === 0 ? [fail('no hay ofertas con políticas')] : offers.flatMap(offerPolicyOutcomes);
  });

function returnLinksOf(bundle: ArtifactBundle): string[] {
  const links = offersOf(jsonLdNodes(bundle)).flatMap((offer) =>
    asNodes(offer['hasMerchantReturnPolicy']).map((policy) => policy['merchantReturnLink']),
  );
  return [...new Set(links.filter((link): link is string => typeof link === 'string'))];
}

const checkLlmsPolicyLinks: Check = (bundle) =>
  withArtifactText(bundle, LLMS, (text) => {
    const document = parseLlmsTxt(text);
    const policySection = document.sections.find((section) => /pol[ií]tic|polic/i.test(section.title));
    const policyLinks = policySection?.urls.length ?? 0;
    return [
      ...returnLinksOf(bundle).map((link) =>
        document.urls.includes(link)
          ? pass(`llms.txt enlaza la política de devoluciones ${link}`)
          : fail(`llms.txt no enlaza la política de devoluciones ${link}`),
      ),
      policyLinks >= MIN_POLICY_LINKS
        ? pass(`la sección de políticas de llms.txt tiene ${policyLinks} enlaces`)
        : fail('la sección de políticas de llms.txt debe enlazar al menos devoluciones y envíos'),
    ];
  });

/** Sin JSON-LD legible no se puede saber qué productos enlazar: ya lo señala el punto del JSON-LD. */
function productLinkOutcome(bundle: ArtifactBundle, urls: readonly string[]): CheckOutcome[] {
  const loaded = loadJsonLd(bundle);
  if (!loaded.ok) {
    return [];
  }
  const productUrls = nodesOfType(loaded.nodes, 'Product')
    .map((product) => product['url'])
    .filter((url): url is string => typeof url === 'string');
  return productUrls.some((url) => urls.includes(url))
    ? [pass('llms.txt enlaza productos del JSON-LD')]
    : [fail('llms.txt no enlaza ningún producto del JSON-LD')];
}

const checkLlmsStructure: Check = (bundle) =>
  withArtifactText(bundle, LLMS, (text) => {
    const document = parseLlmsTxt(text);
    const linked = document.sections.filter((section) => section.urls.length > 0);
    return [
      document.title === undefined
        ? fail('la primera línea no vacía debe ser un encabezado "# Título"')
        : pass(`título: ${document.title}`),
      document.hasSummary ? pass('tiene resumen en un bloque "> "') : fail('falta el resumen en un bloque "> "'),
      linked.length > 0
        ? pass(`${linked.length} secciones con enlaces`)
        : fail('no hay ninguna sección "## " con enlaces'),
      ...productLinkOutcome(bundle, document.urls),
    ];
  });

/** Un agente propio vale: la lista de agentes conocidos es un supuesto, no una condición de la definición. */
function agentOutcome(userAgents: readonly string[]): CheckOutcome {
  const named = userAgents.filter((agent) => agent !== '*');
  const known = named.filter((agent) => KNOWN_AI_AGENTS.includes(agent.toLowerCase()));
  if (known.length > 0) {
    return pass(`robots.txt nombra agentes de IA: ${known.join(', ')}`);
  }
  if (named.length > 0) {
    return pass(
      `robots.txt declara agentes propios (${named.join(', ')}) que no figuran en la lista de agentes de IA conocidos, un supuesto propio del proyecto`,
    );
  }
  return fail('robots.txt no declara ningún agente concreto: solo el comodín *');
}

const checkRobots: Check = (bundle) =>
  withArtifactText(bundle, ROBOTS, (text) => {
    const robots = parseRobots(text);
    return [
      agentOutcome(robots.userAgents),
      robots.sitemaps.length > 0 && robots.sitemaps.every(isHttpsUrl)
        ? pass(`robots.txt declara Sitemap: ${robots.sitemaps.join(', ')}`)
        : fail('robots.txt debe incluir una línea Sitemap con URL https absoluta'),
    ];
  });

function hostOutcome(bundle: ArtifactBundle, locations: readonly string[]): CheckOutcome[] {
  const expected = businessHost(bundle);
  if (expected === undefined) {
    return [];
  }
  const robots = bundle.files[ROBOTS];
  const urls = [...locations, ...(robots === undefined ? [] : parseRobots(robots).sitemaps)];
  const foreign = urls.filter((url) => {
    const host = URL.parse(url)?.host;
    return host !== undefined && host !== expected;
  });
  return foreign.length === 0
    ? [pass(`todas las URL usan el host ${expected}`)]
    : [fail(`el host de ${[...new Set(foreign)].join(', ')} no coincide con el del JSON-LD (${expected})`)];
}

const checkSitemap: Check = (bundle) =>
  withArtifactText(bundle, SITEMAP, (text) => {
    const sitemap = parseSitemap(text);
    if (!sitemap.hasUrlset || sitemap.locations.length === 0) {
      return [fail('sitemap.xml debe tener un <urlset> con al menos un <loc>')];
    }
    return [
      pass(`sitemap.xml con ${sitemap.locations.length} <loc>`),
      sitemap.locations.every(isHttpsUrl)
        ? pass('todas las <loc> son URL https absolutas')
        : fail('todas las <loc> deben ser URL https absolutas'),
      ...hostOutcome(bundle, sitemap.locations),
    ];
  });

export const returnShippingPoliciesPoint: AuditPoint = {
  id: 'return-shipping-policies',
  title: 'Políticas de devolución y envío',
  severity: 'fail',
  recommendation:
    'Añade hasMerchantReturnPolicy y shippingDetails a cada oferta y enlaza ambas políticas desde llms.txt.',
  checks: [checkOfferPolicies, checkLlmsPolicyLinks],
};

export const llmsTxtPoint: AuditPoint = {
  id: 'llms-txt',
  title: 'llms.txt bien formado',
  severity: 'fail',
  recommendation:
    'Empieza llms.txt con un encabezado "# Título", un resumen "> ..." y secciones "## " con enlaces a productos y políticas.',
  checks: [checkLlmsStructure],
};

export const robotsSitemapPoint: AuditPoint = {
  id: 'robots-sitemap',
  title: 'robots.txt y sitemap',
  severity: 'fail',
  recommendation:
    'Declara agentes de IA en robots.txt, añade la línea Sitemap y publica un sitemap.xml con URL https del mismo dominio.',
  checks: [checkRobots, checkSitemap],
};
