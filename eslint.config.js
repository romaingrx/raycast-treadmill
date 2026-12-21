const { defineConfig } = require("eslint/config");
const raycastConfig = require("@raycast/eslint-config");

const BLUETOOTH = ["**/service/**", "ftms-treadmill*", "@stoprocent/*"];
const RAYCAST = ["@raycast/*", "react"];

const mayNotImport = (files, packages, outside) => ({
  files,
  rules: {
    "@typescript-eslint/no-restricted-imports": [
      "error",
      {
        patterns: [
          { group: packages, message: "Bluetooth and Raycast only meet in src/protocol/." },
          ...(outside ? [{ regex: outside, message: "Only src/protocol/ may be used from here." }] : []),
        ],
      },
    ],
  },
});

module.exports = defineConfig([
  ...raycastConfig,
  { rules: { "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }] } },
  mayNotImport(["src/*.{ts,tsx}", "src/raycast/**"], BLUETOOTH),
  mayNotImport(["src/protocol/**"], [...BLUETOOTH, ...RAYCAST], "^\\.\\./"),
  mayNotImport(["src/service/*"], RAYCAST, "^\\.\\./(?!protocol/)"),
  mayNotImport(["src/service/*/**"], RAYCAST, "^\\.\\./\\.\\./(?!protocol/)"),
]);
