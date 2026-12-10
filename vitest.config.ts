import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/core/**/*.ts', 'src/sources/**/*.ts', 'src/engine/alphatab/inspect.ts','src/engine/alphatab/yopu.ts','src/engine/alphatab/chord-labels.ts','src/application/score-opening.ts'],
      reportsDirectory: 'artifacts/coverage',
      reporter: ['text', 'html', 'json-summary','json'],
    },
  },
});
