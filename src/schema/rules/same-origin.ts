import type { PathSegment, ValidationIssue } from '../../load/format-issues.js';
import { dig, productPaths } from './safe-read.js';

function originOf(value: unknown): string | undefined {
  return typeof value === 'string' ? URL.parse(value)?.origin : undefined;
}

function urlPaths(raw: unknown): (readonly PathSegment[])[] {
  return [...productPaths(raw, 'url'), ['policies', 'return', 'url'], ['policies', 'shipping', 'url']];
}

/** Regla R5: todas las URL del negocio comparten origen con `business.url`. */
export function checkSameOrigin(raw: unknown): ValidationIssue[] {
  const businessOrigin = originOf(dig(raw, 'business', 'url'));
  if (businessOrigin === undefined) {
    return [];
  }
  return urlPaths(raw).flatMap((path): ValidationIssue[] => {
    const origin = originOf(dig(raw, ...path));
    if (origin === undefined || origin === businessOrigin) {
      return [];
    }
    return [
      {
        path,
        message: `la URL debe pertenecer al mismo origen que business.url (${businessOrigin})`,
      },
    ];
  });
}
