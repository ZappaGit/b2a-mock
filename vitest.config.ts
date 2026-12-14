import { defineConfig } from 'vitest/config';

const MINIMUM_COVERAGE_PERCENT = 80;

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/bin.ts'],
      thresholds: {
        lines: MINIMUM_COVERAGE_PERCENT,
        functions: MINIMUM_COVERAGE_PERCENT,
        branches: MINIMUM_COVERAGE_PERCENT,
        statements: MINIMUM_COVERAGE_PERCENT,
      },
    },
  },
});
