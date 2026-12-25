import { defineConfig } from 'vitest/config';

// Pure room logic: plain Node, fast.
export default defineConfig({
  test: { include: ['test/core/**/*.test.ts'] },
});
