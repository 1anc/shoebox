import nextTs from "eslint-config-next/typescript";
import { designRules } from "../../eslint.design-rules.mjs";

const config = [
  ...nextTs,
  { files: ["src/**/*.tsx", "src/**/*.ts"], ignores: ["src/components/**"], ...designRules },
  // Copied shadcn/ui files: never edited, so not linted.
  { ignores: ["src/components/**"] },
];

export default config;
