import type { ArtifactFileName } from '../../build/artifact-names.js';
import type { CheckSpec } from '../../schema/audit.js';
import type { Check } from '../types.js';
import { fail, missingFile, nodesOfType, pass, withArtifactText, withJsonLd } from './artifacts.js';

const DEFAULT_MIN_COUNT = 1;

const nodeWord = (count: number): string => (count === 1 ? 'nodo' : 'nodos');

function fileExists(file: ArtifactFileName): Check {
  return (bundle) => (bundle.files[file] === undefined ? [missingFile(file)] : [pass(`${file} existe`)]);
}

/** Busca el texto literal: nunca se interpreta como expresión regular. */
function textContains(file: ArtifactFileName, text: string): Check {
  return (bundle) =>
    withArtifactText(bundle, file, (content) =>
      content.includes(text)
        ? [pass(`${file} contiene «${text}»`)]
        : [fail(`${file} no contiene «${text}»`)],
    );
}

function jsonLdType(typeName: string, minCount: number): Check {
  return (bundle) =>
    withJsonLd(bundle, (nodes) => {
      const count = nodesOfType(nodes, typeName).length;
      const label = `${count} ${nodeWord(count)} de tipo ${typeName}`;
      return count >= minCount
        ? [pass(`${label} (mínimo ${minCount})`)]
        : [fail(`${label} (se esperaban al menos ${minCount})`)];
    });
}

/** Convierte una comprobación declarativa del fichero de definición en una función de comprobación. */
export function compileCheck(spec: CheckSpec): Check {
  switch (spec.kind) {
    case 'file-exists':
      return fileExists(spec.file);
    case 'text-contains':
      return textContains(spec.file, spec.text);
    case 'jsonld-type':
      return jsonLdType(spec.type_name, spec.min_count ?? DEFAULT_MIN_COUNT);
  }
}
