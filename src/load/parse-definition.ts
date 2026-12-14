import {
  isNode,
  isScalar,
  LineCounter,
  parseDocument,
  visit,
  type Document,
  type YAMLError,
} from 'yaml';
import type { PathSegment, ValidationIssue } from './format-issues.js';

export type LineLocator = (path: readonly PathSegment[]) => number | undefined;

export type ParseResult =
  | { readonly ok: true; readonly value: unknown; readonly locateLine: LineLocator }
  | { readonly ok: false; readonly issues: readonly ValidationIssue[] };

const DUPLICATE_KEY_MESSAGE = 'clave duplicada en el mismo nivel';
const KNOWN_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  DUPLICATE_KEY: DUPLICATE_KEY_MESSAGE,
  MULTIPLE_DOCS: 'el fichero contiene varios documentos YAML; solo se admite uno',
  TAG_RESOLVE_FAILED: 'etiqueta YAML no admitida',
};
const ALIAS_MESSAGE = 'los alias YAML (*nombre) no están permitidos';
const EMPTY_MESSAGE = 'el fichero está vacío';

function failure(issues: readonly ValidationIssue[]): ParseResult {
  return { ok: false, issues };
}

function locationAt(lineCounter: LineCounter, offset: number | undefined) {
  if (offset === undefined) {
    return {};
  }
  const { line, col } = lineCounter.linePos(offset);
  return { line, column: col };
}

function firstLineOf(message: string): string {
  const first = message.split('\n')[0] ?? message;
  return first.replace(/\s+at line \d+, column \d+:?$/, '');
}

function toSyntaxIssue(error: YAMLError): ValidationIssue {
  const start = error.linePos?.[0];
  return {
    path: [],
    syntax: true,
    message: KNOWN_ERROR_MESSAGES[error.code] ?? `error de sintaxis YAML: ${firstLineOf(error.message)}`,
    ...(start === undefined ? {} : { line: start.line, column: start.col }),
  };
}

function findAliasIssues(doc: Document.Parsed, lineCounter: LineCounter): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  visit(doc, {
    Alias: (_key, node) => {
      issues.push({
        path: [],
        syntax: true,
        message: ALIAS_MESSAGE,
        ...locationAt(lineCounter, node.range?.[0]),
      });
    },
  });
  return issues;
}

/**
 * Detecta las claves repetidas con un conjunto por mapa: coste lineal. La opción `uniqueKeys` de la
 * librería compara cada clave con todas las anteriores y tardaba 31 s con 40 000 claves.
 */
function findDuplicateKeyIssues(doc: Document.Parsed, lineCounter: LineCounter): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  visit(doc, {
    Map: (_key, map) => {
      const seen = new Set<unknown>();
      for (const pair of map.items) {
        if (!isScalar(pair.key)) {
          continue;
        }
        if (seen.has(pair.key.value)) {
          issues.push({
            path: [],
            syntax: true,
            message: DUPLICATE_KEY_MESSAGE,
            ...locationAt(lineCounter, pair.key.range?.[0]),
          });
        }
        seen.add(pair.key.value);
      }
    },
  });
  return issues;
}

function createLineLocator(doc: Document.Parsed, lineCounter: LineCounter): LineLocator {
  return (path) => {
    for (let length = path.length; length > 0; length -= 1) {
      const node = doc.getIn(path.slice(0, length), true);
      const offset = isNode(node) ? node.range?.[0] : undefined;
      if (offset !== undefined) {
        return lineCounter.linePos(offset).line;
      }
    }
    return undefined;
  };
}

export function parseDefinition(source: string): ParseResult {
  const lineCounter = new LineCounter();
  const doc = parseDocument(source, {
    schema: 'core',
    merge: false,
    uniqueKeys: false,
    lineCounter,
  });

  const syntaxIssues = [...doc.errors, ...doc.warnings].map(toSyntaxIssue);
  if (syntaxIssues.length > 0) {
    return failure(syntaxIssues);
  }
  const structuralIssues = [
    ...findAliasIssues(doc, lineCounter),
    ...findDuplicateKeyIssues(doc, lineCounter),
  ];
  if (structuralIssues.length > 0) {
    return failure(structuralIssues);
  }
  if (doc.contents === null) {
    return failure([{ path: [], syntax: true, message: EMPTY_MESSAGE }]);
  }
  return {
    ok: true,
    value: doc.toJS({ maxAliasCount: 0 }),
    locateLine: createLineLocator(doc, lineCounter),
  };
}
