import type { Route } from './types.js';

export type RouteMatch =
  | { readonly kind: 'found'; readonly route: Route; readonly params: Readonly<Record<string, string>> }
  | { readonly kind: 'method_not_allowed'; readonly allow: readonly string[] }
  | { readonly kind: 'not_found' };

const PARAM_PATTERN = /^\{([A-Za-z_][A-Za-z0-9_]*)\}$/;

/** Trozos de una ruta, sin query string ni barras vacías. Los trozos se comparan tal cual, sin decodificar. */
function segmentsOf(value: string): string[] {
  return value.split('?')[0]!.split('/').filter((segment) => segment !== '');
}

function matchPattern(pattern: string, path: string): Record<string, string> | undefined {
  const expected = segmentsOf(pattern);
  const actual = segmentsOf(path);
  if (expected.length !== actual.length) {
    return undefined;
  }
  const params: Record<string, string> = {};
  for (const [index, segment] of expected.entries()) {
    const param = PARAM_PATTERN.exec(segment);
    const value = actual[index] ?? '';
    if (param !== null) {
      params[param[1] ?? ''] = value;
    } else if (segment !== value) {
      return undefined;
    }
  }
  return params;
}

/** Busca la ruta por método. Si la ruta existe con otro método, devuelve los métodos permitidos (405). */
export function matchRoute(routes: readonly Route[], method: string, path: string): RouteMatch {
  const candidates = routes.flatMap((route) => {
    const params = matchPattern(route.pattern, path);
    return params === undefined ? [] : [{ route, params }];
  });
  if (candidates.length === 0) {
    return { kind: 'not_found' };
  }
  const exact = candidates.find((candidate) => candidate.route.method === method);
  if (exact !== undefined) {
    return { kind: 'found', route: exact.route, params: exact.params };
  }
  return { kind: 'method_not_allowed', allow: [...new Set(candidates.map((candidate) => candidate.route.method))] };
}
