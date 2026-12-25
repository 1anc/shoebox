import { cookies } from "next/headers";
import { createSupabase } from "@/lib/supabase/server";
import { inMemory } from "./in-memory";
import { databaseLedger, memoryLedger, type Ledger } from "./once";

const testLedgers = inMemory("ledgers", () => new Map<string, Ledger>());

/** The signed-in person's ledger, or null when Supabase isn't set up. */
export async function openLedger(): Promise<Ledger | null> {
  const supabase = await createSupabase();
  if (supabase) return databaseLedger(supabase);
  if (process.env.SHOEBOX_TEST_LIBRARY !== "1") return null;
  // One per browser test, like its changes (testChanges in test-library.ts).
  const scope = (await cookies()).get("shoebox-test")?.value ?? "";
  let ledger = testLedgers.get(scope);
  if (!ledger) testLedgers.set(scope, (ledger = memoryLedger()));
  return ledger;
}
