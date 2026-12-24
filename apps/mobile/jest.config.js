/**
 * Mobil birim ve bileşen testleri (jest-expo + React Native Testing Library).
 * pnpm paketleri `node_modules/.pnpm/...` altında durduğu için dönüştürülecek paket kalıbı
 * bu yolu da kapsar.
 * @type {import('jest').Config}
 */
module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/src/test/setup.ts'],
  // Reanimated ve worklets jest'te yerel olmayan (JS) uygulamalarıyla çalışır (ADR-0093).
  resolver: require.resolve('react-native-reanimated/jest/resolver'),
  transformIgnorePatterns: [
    'node_modules/(?!(?:\\.pnpm/[^/]+/node_modules/)?((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|i18next.*|react-i18next|standard-navigation|intl-messageformat|@formatjs/.*|@argus/.*))',
  ],
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
  collectCoverageFrom: ['src/lib/**/*.{ts,tsx}', '!src/**/*.test.{ts,tsx}'],
  coverageThreshold: { global: { lines: 80, statements: 80, functions: 80, branches: 70 } },
  coverageReporters: ['text-summary', 'lcov'],
};
