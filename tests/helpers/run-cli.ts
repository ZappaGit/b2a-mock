import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createMemoryOutput } from '../../src/cli/output.js';
import { run } from '../../src/cli/run.js';

const execFileAsync = promisify(execFile);
const BIN_PATH = join(import.meta.dirname, '../../dist/bin.js');

export interface CliResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface ExecFailure {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

function isExecFailure(error: unknown): error is ExecFailure {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'number' &&
    'stdout' in error &&
    typeof error.stdout === 'string' &&
    'stderr' in error &&
    typeof error.stderr === 'string'
  );
}

/** Ejecuta el CLI compilado (`dist/bin.js`) como proceso real y devuelve su salida. */
export async function runCli(args: readonly string[], cwd?: string): Promise<CliResult> {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [BIN_PATH, ...args], { cwd });
    return { exitCode: 0, stdout, stderr };
  } catch (error: unknown) {
    if (isExecFailure(error)) {
      return { exitCode: error.code, stdout: error.stdout, stderr: error.stderr };
    }
    throw error;
  }
}

/** Ejecuta el CLI con su salida encadenada a otro comando (p. ej. `true`, que cierra la tubería de inmediato). */
export async function runCliPiped(args: readonly string[], consumer: string) {
  const { stdout, stderr } = await execFileAsync('sh', ['-c', `node "$0" "$@" | ${consumer}`, BIN_PATH, ...args]);
  return { stdout, stderr };
}

/** Ejecuta el CLI en este mismo proceso con salida en memoria: cuenta para la cobertura y es rápido. */
export async function runCliInProcess(args: readonly string[]) {
  const output = createMemoryOutput();
  const exitCode = await run(args, { output });
  return { exitCode, stdout: output.stdout, stderr: output.stderr };
}
