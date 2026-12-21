const { defineConfig } = require("eslint/config");
const raycastConfig = require("@raycast/eslint-config");

/** Keeps the parts of src/ apart: see "How it works" in DEVELOPMENT.md. */
const mayNotImport = (files, patterns) => ({
  files,
  rules: { "@typescript-eslint/no-restricted-imports": ["error", { patterns }] },
});

module.exports = defineConfig([
  ...raycastConfig,
  mayNotImport(["src/service/**", "src/protocol/**"], ["@raycast/*", "**/raycast/*"]),
  mayNotImport(
    ["src/protocol/**", "src/raycast/**", "src/*.ts", "src/*.tsx"],
    ["**/service/**", "ftms-treadmill*", "@stoprocent/*"],
  ),
]);
