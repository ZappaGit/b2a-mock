import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface TempDir {
  readonly path: string;
  resolve(...segments: string[]): string;
  cleanup(): Promise<void>;
}

export async function createTempDir(prefix = 'b2a-test-'): Promise<TempDir> {
  const path = await mkdtemp(join(tmpdir(), prefix));
  return {
    path,
    resolve: (...segments) => join(path, ...segments),
    cleanup: () => rm(path, { recursive: true, force: true }),
  };
}
