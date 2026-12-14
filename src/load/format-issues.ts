import type { z } from 'zod';

export type PathSegment = string | number;

export interface ValidationIssue {
  readonly path: readonly PathSegment[];
  readonly message: string;
  readonly line?: number;
  readonly column?: number;
  readonly syntax?: boolean;
}

const ROOT_LABEL = '(raíz)';
const SYNTAX_LABEL = '(sintaxis)';

export function formatPath(path: readonly PathSegment[]): string {
  if (path.length === 0) {
    return ROOT_LABEL;
  }
  return path.reduce<string>((text, segment, index) => {
    if (typeof segment === 'number') {
      return `${text}[${segment}]`;
    }
    return index === 0 ? segment : `${text}.${segment}`;
  }, '');
}

function formatLocation(issue: ValidationIssue): string {
  if (issue.line === undefined) {
    return '';
  }
  if (issue.column === undefined) {
    return ` (línea ${issue.line})`;
  }
  return ` (línea ${issue.line}, columna ${issue.column})`;
}

export function formatIssue(issue: ValidationIssue): string {
  const label = issue.syntax === true ? SYNTAX_LABEL : formatPath(issue.path);
  return `${label}: ${issue.message}${formatLocation(issue)}`;
}

function toSegment(key: PropertyKey): PathSegment {
  return typeof key === 'number' ? key : String(key);
}

export function fromZodIssues(issues: readonly z.core.$ZodIssue[]): ValidationIssue[] {
  return issues.flatMap((issue): ValidationIssue[] => {
    const basePath = issue.path.map(toSegment);
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => ({
        path: [...basePath, key],
        message: `clave desconocida «${key}»`,
      }));
    }
    if (issue.code === 'invalid_key') {
      return [{ path: basePath, message: issue.issues[0]?.message ?? issue.message }];
    }
    return [{ path: basePath, message: issue.message }];
  });
}
