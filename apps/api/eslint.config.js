import base from '@argus/eslint-config/base';

export default [
  ...base,
  {
    // NestJS DI, constructor parametre tiplerini çalışma zamanında okur (emitDecoratorMetadata);
    // `import type` bu metadata'yı siler. Bu yüzden enjekte edilen sınıflar değer olarak import edilmeli.
    files: ['src/**/*.ts'],
    rules: { '@typescript-eslint/consistent-type-imports': 'off' },
  },
];
