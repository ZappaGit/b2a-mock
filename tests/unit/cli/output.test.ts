import { describe, expect, it } from 'vitest';
import { createMemoryOutput, createStreamOutput } from '../../../src/cli/output.js';

describe('createMemoryOutput', () => {
  it('acumula las líneas de stdout en orden', () => {
    // Arrange
    const output = createMemoryOutput();

    // Act
    output.out('primera');
    output.out('segunda');

    // Assert
    expect(output.stdout).toEqual(['primera', 'segunda']);
  });

  it('mantiene stderr separado de stdout', () => {
    const output = createMemoryOutput();

    output.out('resultado');
    output.err('error');

    expect(output.stdout).toEqual(['resultado']);
    expect(output.stderr).toEqual(['error']);
  });

  it('no comparte líneas entre instancias distintas', () => {
    const first = createMemoryOutput();
    const second = createMemoryOutput();

    first.out('solo en la primera');

    expect(second.stdout).toEqual([]);
  });
});

describe('createStreamOutput', () => {
  it('escribe cada línea de resultado en stdout con salto de línea final', () => {
    const stdoutChunks: string[] = [];
    const output = createStreamOutput(
      { write: (chunk) => stdoutChunks.push(chunk) },
      { write: () => 0 },
    );

    output.out('hola');

    expect(stdoutChunks).toEqual(['hola\n']);
  });

  it('neutraliza las secuencias de control de terminal antes de escribir', () => {
    const chunks: string[] = [];
    const output = createStreamOutput({ write: () => 0 }, { write: (chunk) => chunks.push(chunk) });

    output.err(`a${String.fromCharCode(0x1b)}[2Jb${String.fromCharCode(0x202e)}c`);

    expect(chunks).toEqual(['a\\u001b[2Jb\\u202ec\n']);
  });

  it('conserva los saltos de línea y los tabuladores de un texto de varias líneas', () => {
    const chunks: string[] = [];
    const output = createStreamOutput({ write: (chunk) => chunks.push(chunk) }, { write: () => 0 });

    output.out('{\n\t"a": 1\n}');

    expect(chunks).toEqual(['{\n\t"a": 1\n}\n']);
  });

  it('escribe cada línea de error en stderr y no en stdout', () => {
    const stdoutChunks: string[] = [];
    const stderrChunks: string[] = [];
    const output = createStreamOutput(
      { write: (chunk) => stdoutChunks.push(chunk) },
      { write: (chunk) => stderrChunks.push(chunk) },
    );

    output.err('fallo');

    expect(stderrChunks).toEqual(['fallo\n']);
    expect(stdoutChunks).toEqual([]);
  });
});
