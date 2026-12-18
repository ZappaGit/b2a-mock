/** Variable de entorno con el token sintético del mock. Nunca va en el repositorio (AGENTS.md). */
export const ACP_TOKEN_ENV = 'B2A_ACP_TOKEN';

/** Lee el token del entorno y falla al arrancar si falta o está vacío, en lugar de servir sin autenticación. */
export function readAcpToken(env: Readonly<Record<string, string | undefined>>): string {
  const token = env[ACP_TOKEN_ENV]?.trim() ?? '';
  if (token === '') {
    throw new Error(`falta el token del mock: define la variable de entorno ${ACP_TOKEN_ENV}`);
  }
  return token;
}
