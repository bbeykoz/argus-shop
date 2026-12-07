import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    // e2e testleri de (sahte bağımlılıklarla, hızlı) kapsama dahil edilir.
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.spec.ts',
        'src/generated/**',
        'src/main.ts',
        'src/instrument.ts',
        'src/**/*.module.ts',
        'src/test-env.ts',
      ],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
