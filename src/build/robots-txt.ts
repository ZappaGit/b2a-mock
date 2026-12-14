import type { Definition } from '../schema/definition.js';
import { ARTIFACT_FILE_NAMES } from './artifact-names.js';
import { businessOrigin } from './definition-values.js';
import { assertSafeToken } from './sanitize.js';

/** SUPUESTO propio: agentes de IA habituales cuando la definición no lista ninguno. */
export const DEFAULT_AI_AGENTS: readonly string[] = ['GPTBot', 'ClaudeBot', 'PerplexityBot'];
const HEADER =
  '# Generado por b2a-mock a partir de datos sintéticos. No declara conformidad con ningún protocolo.';

function agentGroup(agent: string, policy: 'allow' | 'disallow', disallowPaths: readonly string[]): string[] {
  const rules =
    policy === 'allow'
      ? ['Allow: /', ...disallowPaths.map((path) => `Disallow: ${path}`)]
      : ['Disallow: /'];
  return [`User-agent: ${agent}`, ...rules, ''];
}

export function buildRobotsTxt(definition: Definition): string {
  const access = definition.agent_access;
  const policy = access?.policy ?? 'allow';
  const agents = (access?.agents ?? DEFAULT_AI_AGENTS).map((agent) => assertSafeToken(agent, 'agente'));
  const paths = (access?.disallow_paths ?? []).map((path) => assertSafeToken(path, 'ruta'));

  const lines = [
    HEADER,
    '',
    ...agents.flatMap((agent) => agentGroup(agent, policy, paths)),
    `Sitemap: ${businessOrigin(definition)}/${ARTIFACT_FILE_NAMES.sitemapXml}`,
  ];
  return `${lines.join('\n')}\n`;
}
