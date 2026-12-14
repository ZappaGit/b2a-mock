import { validateDefinitionFile } from '../../load/validate-definition.js';
import { ExitCode } from '../exit-codes.js';
import type { Output } from '../output.js';
import { reportValidation } from './report-validation.js';

export async function runValidate(file: string, output: Output): Promise<ExitCode> {
  const validation = await validateDefinitionFile(file);
  if (!reportValidation(file, validation, output)) {
    return ExitCode.Failed;
  }
  output.out(`OK: ${file} es válido`);
  return ExitCode.Ok;
}
