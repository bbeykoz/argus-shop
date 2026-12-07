/** Conventional Commits: https://www.conventionalcommits.org */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      1,
      'always',
      [
        'api',
        'web',
        'admin',
        'mobile',
        'ui',
        'types',
        'i18n',
        'config',
        'infra',
        'ci',
        'docs',
        'deps',
      ],
    ],
  },
};
