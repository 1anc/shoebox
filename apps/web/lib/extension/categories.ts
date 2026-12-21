/** Category ids sent by the extension: strings only, at most 50. */
export function categoryIdsFrom(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 100)
    .slice(0, 50);
}
