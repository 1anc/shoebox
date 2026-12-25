import { NextResponse, type NextRequest } from "next/server";
import { openLedger } from "@/lib/changes/ledger";
import { isChangeId, isOwner } from "@/lib/changes/once";
import { serverNow } from "@/lib/changes/server-now";
import { fromThisSite, isJson } from "@/lib/changes/same-site";

/**
 * What happened to a change that got no answer (Issue #168). A change that
 * never arrived is called off for good. A plain request rather than a server
 * action, like the changes themselves (../route.ts). Runs as the signed-in person.
 */
export async function POST(request: NextRequest) {
  if (!fromThisSite(request.headers)) return answer(403, null);
  if (!isJson(request.headers)) return answer(415, null);
  const body = (await request.json().catch(() => null)) as { id?: unknown; owner?: unknown } | null;
  if (!isChangeId(body?.id) || !isOwner(body.owner)) return answer(400, null);
  const ledger = await openLedger();
  const settled = ledger ? await ledger.settle(body.id, body.owner) : null;
  return settled ? answer(200, { ...settled, now: serverNow() }) : answer(503, null);
}

function answer(status: number, body: object | null) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
