/** Tipos compartidos del despachador ACP: peticiones, respuestas y rutas. */

export interface AcpRequest {
  readonly method: string;
  readonly path: string;
  /** Cabeceras en minúsculas: el adaptador de `node:http` las normaliza antes de llegar aquí. */
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string | undefined;
}

export interface AcpResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export interface RouteContext {
  readonly params: Readonly<Record<string, string>>;
  readonly body: unknown;
}

export interface RouteResult {
  readonly status: number;
  readonly body: unknown;
}

export interface Route {
  readonly method: string;
  /** Plantilla de ruta con parámetros entre llaves, p. ej. `/checkout_sessions/{id}`. */
  readonly pattern: string;
  readonly handler: (context: RouteContext) => Promise<RouteResult>;
}
