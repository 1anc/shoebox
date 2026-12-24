import { NextResponse, type NextRequest } from "next/server";
import { openLedger } from "@/lib/changes/ledger";
import { isChangeId, once, type About, type ChangeTag } from "@/lib/changes/once";
import { fromThisSite } from "@/lib/changes/same-site";
import { changes } from "@/app/library/change-list";

type AnyChange = {
  run: (...args: unknown[]) => Promise<unknown>;
  about: (...args: unknown[]) => About;
};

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
  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
    args?: unknown;
    tag?: Partial<ChangeTag>;
  } | null;
  const name = body?.name;
  const tag = body?.tag;
  if (
    typeof name !== "string" ||
    !Object.hasOwn(changes, name) ||
    !Array.isArray(body?.args) ||
    !isChangeId(tag?.id) ||
    !Number.isFinite(tag.age)
  )
    return answer(400, { error: "Unknown change" });
  const args = body.args as unknown[];
  const one = changes[name as keyof typeof changes] as unknown as AnyChange;
  const ledger = await openLedger();
  // Not set up on this copy: the change itself says so.
  if (!ledger) return answer(200, { state: "answered", result: await one.run(...args) });
  const sent = await once(ledger, { id: tag.id, age: tag.age as number }, one.about(...args), () =>
    one.run(...args),
  );
  return answer(sent.state === "unreachable" ? 503 : 200, sent);
}

function answer(status: number, body: object) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
