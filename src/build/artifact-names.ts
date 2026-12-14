/** Nombres fijos de los ficheros que genera `b2a build`: nunca se derivan de la entrada del usuario. */
export const ARTIFACT_FILE_NAMES = {
  jsonLd: 'structured-data.jsonld',
  llmsTxt: 'llms.txt',
  robotsTxt: 'robots.txt',
  sitemapXml: 'sitemap.xml',
} as const;

export type ArtifactFileName = (typeof ARTIFACT_FILE_NAMES)[keyof typeof ARTIFACT_FILE_NAMES];

/** Los cuatro nombres como lista, tipada como tupla no vacía para poder usarla en `z.enum`. */
export const ARTIFACT_FILE_NAME_LIST = Object.values(ARTIFACT_FILE_NAMES) as [
  ArtifactFileName,
  ...ArtifactFileName[],
];
