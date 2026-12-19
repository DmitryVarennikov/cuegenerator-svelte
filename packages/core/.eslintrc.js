module.exports = {
  root: true,
  env: {
    es6: true,
    node: true,
  },
  extends: [
    'eslint:recommended',
    'plugin:import/errors',
    'plugin:import/warnings',
    'plugin:import/typescript',
    'plugin:@typescript-eslint/eslint-recommended',
  ],
  parser: '@typescript-eslint/parser',
  parserOptions: {
    project: ['tsconfig.json'],
    sourceType: 'module',
  },
  ignorePatterns: ['/build/**/*', '.eslintrc.js', 'jest.config.js'],
  plugins: ['@typescript-eslint', 'import'],
  rules: {
    // the quote style prettier picks: double quotes when the string holds a single quote
    quotes: ['warn', 'single', { avoidEscape: true }],
    // the base rule does not know TypeScript: it reports constructor parameter properties as unused
    'no-unused-vars': 'off',
    '@typescript-eslint/no-unused-vars': 'warn',
  },
  overrides: [
    {
      files: ['**/*.test.ts'],
      env: { jest: true },
    },
  ],
};
