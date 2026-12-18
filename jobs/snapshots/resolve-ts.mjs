// Resolve hook for register.mjs: "./details" becomes "./details.ts" when only
// the TypeScript file exists.
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (err) {
    const relative = specifier.startsWith("./") || specifier.startsWith("../");
    if (relative && err?.code === "ERR_MODULE_NOT_FOUND") return next(`${specifier}.ts`, context);
    throw err;
  }
}
