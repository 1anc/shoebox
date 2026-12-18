// Lets Node run the TypeScript job directly (node --import ./register.mjs run.ts).
// Node strips the types itself; this only adds the ".ts" that the shared
// packages leave off their imports. No build step and no extra library.
import { register } from "node:module";

register("./resolve-ts.mjs", import.meta.url);
