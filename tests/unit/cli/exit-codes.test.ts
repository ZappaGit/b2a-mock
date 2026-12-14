import { describe, expect, it } from 'vitest';
import { ExitCode, InputOutputError } from '../../../src/cli/exit-codes.js';

describe('ExitCode', () => {
  it('distingue éxito, fallo de validación y error de uso', () => {
    expect([ExitCode.Ok, ExitCode.Failed, ExitCode.Usage]).toEqual([0, 1, 2]);
  });
});

describe('InputOutputError', () => {
  it('incluye la ruta y la causa en el mensaje', () => {
    // Arrange
    const cause = new Error('ENOTDIR');

    // Act
    const error = new InputOutputError('/tmp/salida', 'No se pudo crear la carpeta', cause);

    // Assert
    expect(error.message).toBe('No se pudo crear la carpeta "/tmp/salida": ENOTDIR');
    expect(error.path).toBe('/tmp/salida');
    expect(error.cause).toBe(cause);
    expect(error.name).toBe('InputOutputError');
  });

  it('omite la causa del mensaje cuando no se indica', () => {
    const error = new InputOutputError('/tmp/entrada.yml', 'No se pudo leer el fichero');

    expect(error.message).toBe('No se pudo leer el fichero "/tmp/entrada.yml"');
    expect(error.cause).toBeUndefined();
  });

  it('usa el texto de una causa que no es un Error', () => {
    const error = new InputOutputError('/tmp/x', 'No se pudo leer el fichero', 'texto suelto');

    expect(error.message).toBe('No se pudo leer el fichero "/tmp/x": texto suelto');
  });
});
