import nextTs from "eslint-config-next/typescript";
import { designRules } from "../../eslint.design-rules.mjs";

const config = [
  ...nextTs,
  { files: ["**/*.ts", "**/*.tsx"], ...designRules },
  { ignores: ["dist/**", "test-results/**", "playwright-report/**"] },
];

export default config;
