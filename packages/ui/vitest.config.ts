import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // Grafiğin etkileşimi tarayıcı ister: yönetim paneli ve satış özeti e2e'lerinde denenir.
      exclude: ['src/**/*.test.{ts,tsx}', 'src/index.ts', 'src/trend-chart.tsx'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
