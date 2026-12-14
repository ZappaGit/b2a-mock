import type { Definition } from '../schema/definition.js';
import { ARTIFACT_FILE_NAMES, type ArtifactFileName } from './artifact-names.js';
import { buildJsonLd } from './jsonld.js';
import { buildLlmsTxt } from './llms-txt.js';
import { buildRobotsTxt } from './robots-txt.js';
import { buildSitemapXml } from './sitemap-xml.js';

export interface GeneratedArtifact {
  readonly fileName: ArtifactFileName;
  readonly content: string;
}

/** Genera los cuatro ficheros en memoria. Es una función pura: no toca el disco. */
export function buildArtifacts(definition: Definition): readonly GeneratedArtifact[] {
  return [
    { fileName: ARTIFACT_FILE_NAMES.jsonLd, content: buildJsonLd(definition) },
    { fileName: ARTIFACT_FILE_NAMES.llmsTxt, content: buildLlmsTxt(definition) },
    { fileName: ARTIFACT_FILE_NAMES.robotsTxt, content: buildRobotsTxt(definition) },
    { fileName: ARTIFACT_FILE_NAMES.sitemapXml, content: buildSitemapXml(definition) },
  ];
}
