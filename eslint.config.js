import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["web/vendor/", "old/", ".venv/", "playwright-report/", "test-results/"] },
  js.configs.recommended,
  {
    rules: {
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-var": "error",
      "prefer-const": "error",
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      // Text from photos, files and the forecast must never be read as HTML.
      "no-restricted-properties": [
        "error",
        { property: "innerHTML", message: "Use textContent or the helpers in dom.js." },
        { property: "outerHTML", message: "Use textContent or the helpers in dom.js." },
        { property: "insertAdjacentHTML", message: "Use textContent or the helpers in dom.js." },
      ],
    },
  },
  { files: ["web/js/**"], languageOptions: { globals: globals.browser } },
  {
    files: ["tests/**", "*.config.js"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
