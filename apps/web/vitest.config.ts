import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      // Sayfa ve yerleşimler Faz 3'te Playwright ile test edilecek; burada iş mantığı ölçülür.
      include: ['src/lib/**/*.ts', 'src/env.ts'],
      exclude: ['src/**/*.test.{ts,tsx}'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
