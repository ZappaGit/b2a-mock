import { describe, expect, it } from 'vitest';
import { readControlToken } from '../../../src/acp/config.js';

describe('readControlToken', () => {
  it('devuelve el token de control cuando está definido y es distinto del de ACP', () => {
    // Arrange
    const env = { B2A_ACP_TOKEN: 'acp-sintetico', B2A_CONTROL_TOKEN: 'control-sintetico' };

    // Act
    const token = readControlToken(env);

    // Assert
    expect(token).toBe('control-sintetico');
  });

  it('falla al arrancar si falta el token de control, nombrando la variable', () => {
    // Arrange
    const env = { B2A_ACP_TOKEN: 'acp-sintetico' };

    // Act
    const attempt = () => readControlToken(env);

    // Assert
    expect(attempt).toThrow(/B2A_CONTROL_TOKEN/);
  });

  it('falla si el token de control está vacío o solo tiene espacios', () => {
    // Arrange
    const env = { B2A_ACP_TOKEN: 'acp-sintetico', B2A_CONTROL_TOKEN: '   ' };

    // Act
    const attempt = () => readControlToken(env);

    // Assert
    expect(attempt).toThrow(/B2A_CONTROL_TOKEN/);
  });

  it('falla si coincide con el token de ACP, porque el agente lo conoce', () => {
    // Arrange
    const env = { B2A_ACP_TOKEN: 'mismo-token', B2A_CONTROL_TOKEN: 'mismo-token' };

    // Act
    const attempt = () => readControlToken(env);

    // Assert
    expect(attempt).toThrow(/no puede ser igual/);
  });
});
