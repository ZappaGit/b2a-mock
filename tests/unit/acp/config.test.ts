import { describe, expect, it } from 'vitest';
import { ACP_TOKEN_ENV, readAcpToken } from '../../../src/acp/config.js';

describe('readAcpToken', () => {
  it('lee el token sintético de la variable de entorno', () => {
    expect(readAcpToken({ [ACP_TOKEN_ENV]: 'token-sintetico' })).toBe('token-sintetico');
  });

  it('falla al arrancar si la variable no está definida, y nombra la variable', () => {
    expect(() => readAcpToken({})).toThrow(ACP_TOKEN_ENV);
  });

  it('falla si la variable está vacía o solo tiene espacios', () => {
    expect(() => readAcpToken({ [ACP_TOKEN_ENV]: '   ' })).toThrow(ACP_TOKEN_ENV);
  });
});
