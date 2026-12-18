// @ts-check
import i18next from 'eslint-plugin-i18next';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import base from './base.js';

/**
 * React arayüzleri (web, admin, mobil, ui) için kurallar.
 * `i18next/no-literal-string`: JSX içinde sabit metin yasak; tüm metinler çeviri dosyalarından
 * gelir (CLAUDE.md 1.4 madde 9 ve 6.2).
 * @type {import('eslint').Linter.Config[]}
 */
export default [
  ...base,
  {
    files: ['**/*.{ts,tsx,js,jsx}'],
    languageOptions: {
      globals: { ...globals.browser },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['**/*.tsx', '**/*.jsx'],
    plugins: { i18next },
    rules: {
      'i18next/no-literal-string': [
        'error',
        {
          mode: 'jsx-only',
          // `t`, `tPayment`, `tCommon` gibi çevirmen fonksiyonlarının argümanları anahtardır.
          callees: {
            exclude: [
              'i18n(ext)?',
              't',
              't[A-Z]\\w*',
              // next-intl zengin metin: `t.rich('anahtar', { etiket: (parça) => <a>… })`.
              't(?:[A-Z]\\w*)?\\.rich',
              'require',
              'addEventListener',
              'removeEventListener',
              'postMessage',
              'getElementById',
              'dispatch',
              'commit',
              'includes',
              'indexOf',
              'endsWith',
              'startsWith',
              // Erişilebilirlik özniteliklerine verilen alan kimliği (`@argus/ui`).
              'fieldAria',
            ],
          },
          'jsx-attributes': {
            include: ['alt', 'title', 'placeholder', 'aria-label', 'aria-description', 'label'],
          },
        },
      ],
    },
  },
  {
    files: ['**/*.test.tsx', '**/*.spec.tsx'],
    rules: { 'i18next/no-literal-string': 'off' },
  },
];
