/**
 * The AI daily budget, counted per owner per day (UTC) in ai_usage
 * (architecture pattern 1). Used by the background worker through the
 * owner-scoped helper, so one person's calls never count against another's.
 */
import type { asOwner } from "@shoebox/db/as-owner";
import type { AiBudget } from "./types";

type OwnerDb = ReturnType<typeof asOwner>;

/** Calls per person per day unless AI_DAILY_BUDGET says otherwise. */
export const DEFAULT_DAILY_BUDGET = 500;

export function dailyBudgetFrom(env: Record<string, string | undefined> = process.env): number {
  const value = Number.parseInt(env.AI_DAILY_BUDGET ?? "", 10);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_DAILY_BUDGET;
}

export function ownerBudget(
  db: OwnerDb,
  perDay: number,
  now: () => Date = () => new Date(),
): AiBudget {
  return {
    async take() {
      if (perDay <= 0) return false;
      const day = now().toISOString().slice(0, 10);
      // Two workers may count at once: each change only succeeds if the
      // count is still what it read, so a few tries settle it.
      for (let tries = 0; tries < 5; tries++) {
        const read = await db.select("ai_usage", "id, calls").eq("day", day).maybeSingle();
        if (read.error) throw new Error(`Couldn't read the AI budget: ${read.error.message}`);
        const row = read.data as { id: string; calls: number } | null;
        if (!row) {
          const added = await db.insert("ai_usage", { day, calls: 1 });
          if (!added.error) return true;
          if (added.error.code !== "23505")
            throw new Error(`Couldn't count the AI call: ${added.error.message}`);
          continue;
        }
        if (row.calls >= perDay) return false;
        const counted = await db
          .update("ai_usage", { calls: row.calls + 1 })
          .eq("id", row.id)
          .eq("calls", row.calls)
          .select("id");
        if (counted.error) throw new Error(`Couldn't count the AI call: ${counted.error.message}`);
        if (counted.data.length) return true;
      }
      throw new Error("Couldn't count the AI call: too many at once");
    },
  };
}
