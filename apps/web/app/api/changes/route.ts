import { NextResponse, type NextRequest } from "next/server";
import { openLedger } from "@/lib/changes/ledger";
import { once, readTag, type About } from "@/lib/changes/once";
import { serverNow } from "@/lib/changes/server-now";
import { fromThisSite, isJson } from "@/lib/changes/same-site";
import { changes } from "@/app/library/change-list";

type AnyChange = {
  run: (...args: unknown[]) => Promise<unknown>;
  without?: (skip: Set<string>, ...args: unknown[]) => unknown[];
  about: (...args: unknown[]) => About;
};

/** Far more than any note; the same as Next.js allows its server actions. */
const MAX_BYTES = 1_000_000;

/**
 * Makes one change from the list in change-list.ts, at most once however many
 * times it is sent (Issue #168). A plain request rather than a server action:
 * Next.js sends those one at a time and can't give up on one, so a request that
 * hangs would hold up every later change. The name also still means the same
 * after an update of the app, which a server action's id doesn't. Runs as the
 * signed-in person, so Row Level Security applies.
 */
export async function POST(request: NextRequest) {
  if (!fromThisSite(request.headers)) return answer(403, { error: "Not from this site" });
  if (!isJson(request.headers)) return answer(415, { error: "Not JSON" });
  const text = await request.text();
  if (text.length > MAX_BYTES) return answer(413, { error: "Too long" });
  const body = read(text);
  if (!body) return answer(400, { error: "Unknown change" });
  const { one, args, tag, about } = body;
  const run = async (skip: string[]) =>
    one.run(...(skip.length && one.without ? one.without(new Set(skip), ...args) : args));
  const ledger = await openLedger();
  // Not set up on this copy: the change itself says so.
  if (!ledger) return answer(200, { state: "answered", result: await run([]) });
  const sent = await once(ledger, tag, about, run);
  // When it was made, by this clock: a list loaded after this has it (instant.tsx).
  return answer(sent.state === "unreachable" ? 503 : 200, { ...sent, now: serverNow() });
}

/** The change a request asks for, or null when it isn't one Shoebox knows. */
function read(text: string) {
  try {
    const { name, args, tag: sentAlong } = JSON.parse(text) as Record<string, unknown>;
    const tag = readTag(sentAlong);
    if (typeof name !== "string" || !Object.hasOwn(changes, name) || !Array.isArray(args) || !tag)
      return null;
    const one = changes[name as keyof typeof changes] as unknown as AnyChange;
    // Values of the wrong kind make this throw, before anything is changed.
    return { one, args: args as unknown[], tag, about: one.about(...(args as unknown[])) };
  } catch {
    return null;
  }
}

function answer(status: number, body: object) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
