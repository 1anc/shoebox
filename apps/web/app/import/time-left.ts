/**
 * A rough "time left" for a long step, from how fast it has gone so far.
 * Returns null until there is enough to go on (some work done, a second or
 * two passed), so the page never shows a wild first guess.
 */
export function timeLeft(done: number, total: number, elapsedMs: number): string | null {
  if (done <= 0 || done >= total || elapsedMs < 1500) return null;
  const left = (elapsedMs / done) * (total - done);
  if (left < 10_000) return "A few seconds left";
  if (left < 55_000) return `About ${Math.round(left / 10_000) * 10} seconds left`;
  const minutes = Math.max(1, Math.round(left / 60_000));
  return `About ${minutes} ${minutes === 1 ? "minute" : "minutes"} left`;
}
