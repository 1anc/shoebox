import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { designRules } from "../../eslint.design-rules.mjs";

const config = [
  ...nextVitals,
  ...nextTs,
  { files: ["**/*.ts", "**/*.tsx"], ...designRules },
  { ignores: [".next/**", "next-env.d.ts"] },
];

export default config;
