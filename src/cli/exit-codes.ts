export const ExitCode = { Ok: 0, Failed: 1, Usage: 2 } as const;
export type ExitCode = (typeof ExitCode)[keyof typeof ExitCode];

export function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function buildInputOutputMessage(path: string, description: string, cause: unknown): string {
  const base = `${description} "${path}"`;
  return cause === undefined ? base : `${base}: ${describeError(cause)}`;
}

export class InputOutputError extends Error {
  override readonly name = 'InputOutputError';
  readonly path: string;

  constructor(path: string, description: string, cause?: unknown) {
    super(buildInputOutputMessage(path, description, cause), { cause });
    this.path = path;
  }
}
