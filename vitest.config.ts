import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/server/**/*.ts','src/platform/web-source-import.ts','src/platform/cooperative-sqlite.ts','src/core/**/*.ts', 'src/sources/**/*.ts', 'src/engine/alphatab/score-pdf.ts','src/engine/alphatab/score-preview.ts','src/platform/download-file.ts','src/engine/alphatab/inspect.ts','src/engine/alphatab/prepare-score.ts','src/engine/alphatab/yopu.ts','src/engine/alphatab/display-score.ts','src/engine/alphatab/tied-chord-labels.ts','src/engine/alphatab/tuplet-slurs.ts','src/engine/alphatab/arpeggio-notation.ts','src/engine/alphatab/numbered-notation.ts','src/engine/alphatab/lyric-rendering.ts','src/engine/alphatab/reader-typography.ts','src/engine/alphatab/chord-rendering.ts','src/engine/alphatab/chord-labels.ts','src/engine/alphatab/strum-rendering.ts','src/application/**/*.ts','src/storage/**/*.ts','src/engine/alphatab/practice-engine.ts','src/reader/line-follow.ts','src/reader/scroll-route.ts','src/reader/route-scroll.ts','src/reader/playback-cursor.ts','src/reader/auto-scroll.ts','src/reader/pagination.ts','src/reader/viewport-size.ts','src/reader/layout.ts','src/reader/layout-scheduler.ts','src/reader/spike-sample.ts','src/engine/alphatab/layout-output.ts','src/engine/alphatab/performance-order.ts','src-tauri/source-capture.js','src/platform/pick-score.ts','src/platform/file-gateway.ts','src/platform/source-import.ts','src/platform/atomic-storage.ts','scripts/reader-smoke-assertions.mjs'],
      reportsDirectory: 'artifacts/coverage',
      reporter: ['text', 'html', 'json-summary','json'],
    },
  },
});
