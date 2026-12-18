import { Command, CommanderError, Option } from 'commander';
import { runAudit, type AuditOptions } from './commands/audit.js';
import { runBuild } from './commands/build.js';
import { DEFAULT_SERVE_PORT, runServe } from './commands/serve.js';
import { runValidate } from './commands/validate.js';
import { describeError, ExitCode, InputOutputError } from './exit-codes.js';
import { translateCommanderMessage } from './messages.js';
import type { Output } from './output.js';

export interface CliDependencies {
  readonly output: Output;
  /** Entorno del proceso; por defecto, `process.env`. Se inyecta en las pruebas. */
  readonly env?: NodeJS.ProcessEnv;
}

interface RunState {
  exitCode: ExitCode;
}

const MAX_PORT = 65535;

function parsePort(text: string): number | undefined {
  const port = Number(text);
  return Number.isInteger(port) && port >= 0 && port <= MAX_PORT ? port : undefined;
}

function writeLines(text: string, write: (line: string) => void): void {
  const lines = text.split('\n');
  if (lines.at(-1) === '') {
    lines.pop();
  }
  lines.forEach((line) => write(line));
}

function buildProgram(output: Output, state: RunState, env: NodeJS.ProcessEnv): Command {
  const program = new Command('b2a')
    .description('CLI y mock de negocio para agentes de compra (B2A). Solo datos sintéticos.')
    .exitOverride()
    .configureOutput({
      writeOut: (text) => writeLines(text, (line) => output.out(line)),
      writeErr: (text) => writeLines(text, (line) => output.err(line)),
      outputError: (text, write) => write(translateCommanderMessage(text)),
    });

  program
    .command('validate')
    .description('Valida un fichero de definición y muestra cada error con su ruta y motivo')
    .argument('<fichero>', 'fichero de definición (YAML o JSON)')
    .action(async (file: string) => {
      state.exitCode = await runValidate(file, output);
    });

  program
    .command('build')
    .description('Genera JSON-LD, llms.txt, robots.txt y sitemap.xml desde una definición válida')
    .argument('<fichero>', 'fichero de definición (YAML o JSON)')
    .requiredOption('--out <carpeta>', 'carpeta donde se escriben los ficheros generados')
    .option('--scenario <id>', 'aplica un escenario de la definición a los ficheros generados')
    .action(async (file: string, options: { out: string; scenario?: string }) => {
      state.exitCode = await runBuild(file, options.out, output, options.scenario);
    });

  program
    .command('serve')
    .description('Arranca el mock ACP en 127.0.0.1 desde una definición válida. Simulación, sin conformidad con ACP')
    .argument('<fichero>', 'fichero de definición (YAML o JSON)')
    .option('--scenario <id>', 'escenario de prompt injection que se aplica en tiempo de ejecución')
    .option('--port <n>', 'puerto de escucha (0 elige uno libre)', String(DEFAULT_SERVE_PORT))
    .action(async (file: string, options: { scenario?: string; port: string }) => {
      const port = parsePort(options.port);
      if (port === undefined) {
        output.err(`--port debe ser un entero entre 0 y ${MAX_PORT}`);
        state.exitCode = ExitCode.Usage;
        return;
      }
      state.exitCode = await runServe(file, { scenario: options.scenario, port }, output, env);
    });

  program
    .command('audit')
    .description('Audita los ficheros generados y resume el cumplimiento de los 8 puntos de preparación B2A')
    .argument('<carpeta>', 'carpeta con los ficheros generados por "b2a build"')
    .addOption(
      new Option('--format <formato>', 'formato del informe').choices(['text', 'json']).default('text'),
    )
    .option('--definition <fichero>', 'definición cuya sección audit ajusta los puntos por defecto')
    .action(async (directory: string, options: AuditOptions) => {
      state.exitCode = await runAudit(directory, options, output);
    });

  return program;
}

function exitCodeForFailure(error: unknown, output: Output): ExitCode {
  if (error instanceof CommanderError) {
    return error.exitCode === 0 ? ExitCode.Ok : ExitCode.Usage;
  }
  if (error instanceof InputOutputError) {
    output.err(`error: ${error.message}`);
    return ExitCode.Usage;
  }
  output.err(`error inesperado: ${describeError(error)}`);
  return ExitCode.Usage;
}

/** Punto de entrada del CLI: devuelve el código de salida, nunca llama a process.exit. */
export async function run(argv: readonly string[], dependencies: CliDependencies): Promise<ExitCode> {
  const state: RunState = { exitCode: ExitCode.Ok };
  const program = buildProgram(dependencies.output, state, dependencies.env ?? process.env);
  try {
    await program.parseAsync(argv, { from: 'user' });
    return state.exitCode;
  } catch (error: unknown) {
    return exitCodeForFailure(error, dependencies.output);
  }
}
