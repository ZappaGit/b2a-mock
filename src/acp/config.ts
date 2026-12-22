/** Variables de entorno con los tokens sintéticos del mock. Nunca van en el repositorio (AGENTS.md). */
export const ACP_TOKEN_ENV = 'B2A_ACP_TOKEN';
export const CONTROL_TOKEN_ENV = 'B2A_CONTROL_TOKEN';

type Env = Readonly<Record<string, string | undefined>>;

/** Lee un token del entorno y falla al arrancar si falta o está vacío, en lugar de servir sin autenticación. */
function readToken(env: Env, name: string, purpose: string): string {
  const token = env[name]?.trim() ?? '';
  if (token === '') {
    throw new Error(`falta el token ${purpose}: define la variable de entorno ${name}`);
  }
  return token;
}

export function readAcpToken(env: Env): string {
  return readToken(env, ACP_TOKEN_ENV, 'del mock');
}

/** Token del endpoint de control (D29). Debe ser distinto del de ACP: el agente conoce el de ACP. */
export function readControlToken(env: Env): string {
  const control = readToken(env, CONTROL_TOKEN_ENV, 'de control');
  if (control === env[ACP_TOKEN_ENV]?.trim()) {
    throw new Error(`${CONTROL_TOKEN_ENV} no puede ser igual que ${ACP_TOKEN_ENV}: el agente conoce el token de ACP`);
  }
  return control;
}
