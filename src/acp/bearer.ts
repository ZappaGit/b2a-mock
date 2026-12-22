import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Comprobación del token Bearer. Compartida por el protocolo ACP y por el endpoint de control (D29),
 * cada uno con su propio token. Se compara el resumen SHA-256: longitud fija, tiempo independiente de
 * cuánto coincide el token.
 */
const BEARER = /^Bearer (.+)$/;

export const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

export function isAuthorized(authorization: string | undefined, tokenDigest: Buffer): boolean {
  const token = BEARER.exec(authorization ?? '')?.[1];
  return token !== undefined && timingSafeEqual(digest(token), tokenDigest);
}
