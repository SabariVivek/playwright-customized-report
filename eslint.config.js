// @ts-check
const tseslint = require("typescript-eslint");
const eslintConfigPrettier = require("eslint-config-prettier");

module.exports = tseslint.config(
  {
    ignores: [
      "node_modules/**",
      ".features-gen/**",
      "playwright-report/**",
      "test-results/**",
      "src/data/request_body/**",
      "src/data/schemas/**",
      "playwright/**",
      "automation-report-media/**",
    ],
  },
  tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", ignoreRestSiblings: true }],
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    files: ["**/*.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    // Playwright's `expect` matchers can only be typed by augmenting its ambient namespace, whose
    // `Matchers<R, T>` shape requires the unused `T` even though this file never reads it.
    files: ["src/assert/apiSchemaValidation.ts"],
    rules: {
      "@typescript-eslint/no-namespace": "off",
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  eslintConfigPrettier,
);
