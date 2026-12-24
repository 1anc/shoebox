"use server";

import { openLedger } from "@/lib/changes/ledger";
import { isChangeId, once, type About, type ChangeTag, type Sent } from "@/lib/changes/once";
import { changes, type ChangeAnswer, type ChangeArgs, type ChangeName } from "./change-list";

/**
 * Makes one change from the list in change-list.ts, at most once however many
 * times it is sent (Issue #168).
 */
export async function sendChange<N extends ChangeName>(
  name: N,
  args: ChangeArgs<N>,
  tag: ChangeTag,
): Promise<Sent<ChangeAnswer<N>>> {
  if (!Object.hasOwn(changes, name) || !isChangeId(tag?.id) || !Number.isFinite(tag.age))
    throw new Error("Unknown change");
  // Each entry's `run` and `about` take the same arguments; TypeScript can't
  // follow that through a name chosen at run time.
  const one = changes[name] as unknown as {
    run: (...args: unknown[]) => Promise<ChangeAnswer<N>>;
    about: (...args: unknown[]) => About;
  };
  const make = () => one.run(...args);
  const ledger = await openLedger();
  // Not set up on this copy: the change itself says so.
  if (!ledger) return { state: "answered", result: await make() };
  return once(ledger, tag, one.about(...args), make);
}
