import js from "@eslint/js";
import parser from "@typescript-eslint/parser";

export default [
  { ignores: [".next/**", ".netlify/**", "coverage/**", "next-env.d.ts"] },
  js.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: { parser },
    rules: {
      // TypeScript resolves type declarations and globals, including JSX.
      "no-undef": "off",
      "no-unused-vars": "off",
    },
  },
  {
    files: ["**/*.mjs", "**/*.cjs"],
    languageOptions: {
      globals: Object.fromEntries(
        ["process", "console", "Buffer", "URL", "fetch", "AbortSignal", "setTimeout", "clearTimeout", "Response", "Headers", "Request", "URLSearchParams", "crypto"]
          .map(name => [name, "readonly"]),
      ),
    },
  },
  {
    // Input validators deliberately reject control codes.
    files: ["lib/catalog/website.ts", "lib/integrations/r2.ts", "lib/integrations/whatsapp.ts"],
    rules: { "no-control-regex": "off" },
  },
];
