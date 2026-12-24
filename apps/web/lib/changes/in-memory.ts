/**
 * Something the browser tests keep in the server's memory instead of a
 * database. Next.js loads a module once for the pages and again for each
 * address under /api, so a plain variable would be a different one in each.
 */
export function inMemory<T>(name: string, make: () => T): T {
  const all = globalThis as unknown as { shoeboxTest?: Record<string, unknown> };
  all.shoeboxTest ??= {};
  return (all.shoeboxTest[name] ??= make()) as T;
}
