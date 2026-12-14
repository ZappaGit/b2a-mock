#!/usr/bin/env node
import { hasErrorCode } from './cli/exit-codes.js';
import { createStreamOutput } from './cli/output.js';
import { run } from './cli/run.js';

// Un lector que cierra la tubería (p. ej. `b2a audit carpeta | head`) no es un fallo del CLI.
// Cualquier otro error de escritura sí lo es y se vuelve a lanzar.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (error: unknown) => {
    if (!hasErrorCode(error, 'EPIPE')) {
      throw error;
    }
  });
}

process.exitCode = await run(process.argv.slice(2), {
  output: createStreamOutput(process.stdout, process.stderr),
});
