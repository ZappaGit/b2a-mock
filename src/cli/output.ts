export interface Output {
  out(line: string): void;
  err(line: string): void;
}

export interface MemoryOutput extends Output {
  readonly stdout: readonly string[];
  readonly stderr: readonly string[];
}

export interface WritableLike {
  write(chunk: string): unknown;
}

const BIDI_CONTROLS = String.fromCharCode(0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069);
/** Controles de terminal y de dirección del texto, salvo el tabulador y el salto de línea. */
const TERMINAL_CONTROLS = new RegExp(`[\\u0000-\\u0008\\u000B-\\u001F\\u007F-\\u009F${BIDI_CONTROLS}]`, 'g');

const escapeControl = (char: string): string => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`;

/**
 * Un fichero ajeno no debe poder borrar la pantalla, cambiar el título de la ventana ni falsear los
 * errores con secuencias de escape: los controles se muestran escritos como `\u001b`.
 */
function neutralizeTerminalControls(text: string): string {
  return text.replace(TERMINAL_CONTROLS, escapeControl);
}

export function createMemoryOutput(): MemoryOutput {
  const stdoutLines: string[] = [];
  const stderrLines: string[] = [];

  return {
    out: (line) => {
      stdoutLines.push(line);
    },
    err: (line) => {
      stderrLines.push(line);
    },
    get stdout() {
      return [...stdoutLines];
    },
    get stderr() {
      return [...stderrLines];
    },
  };
}

export function createStreamOutput(stdout: WritableLike, stderr: WritableLike): Output {
  return {
    out: (line) => {
      stdout.write(`${neutralizeTerminalControls(line)}\n`);
    },
    err: (line) => {
      stderr.write(`${neutralizeTerminalControls(line)}\n`);
    },
  };
}
