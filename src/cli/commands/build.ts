import { buildArtifacts } from '../../build/build-artifacts.js';
import { writeArtifacts } from '../../build/write-artifacts.js';
import { applyBuildScenario, type BuildScenarioResult } from '../../scenarios/apply-build-scenario.js';
import { validateDefinitionFile } from '../../load/validate-definition.js';
import { ExitCode } from '../exit-codes.js';
import type { Output } from '../output.js';
import { reportValidation } from './report-validation.js';

export async function runBuild(
  file: string,
  outDir: string,
  output: Output,
  scenarioId?: string,
): Promise<ExitCode> {
  const validation = await validateDefinitionFile(file);
  if (!reportValidation(file, validation, output) || validation.definition === undefined) {
    return ExitCode.Failed;
  }
  const selected: BuildScenarioResult =
    scenarioId === undefined
      ? { ok: true, definition: validation.definition }
      : applyBuildScenario(validation.definition, scenarioId);
  if (!selected.ok) {
    output.err(selected.message);
    return ExitCode.Usage;
  }
  const written = await writeArtifacts(outDir, buildArtifacts(selected.definition));
  written.forEach((path) => output.out(`Generado: ${path}`));
  output.out(`${written.length} ficheros generados en ${outDir}`);
  return ExitCode.Ok;
}
