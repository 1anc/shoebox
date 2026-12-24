import { NextResponse, type NextRequest } from "next/server";
import { openLedger } from "@/lib/changes/ledger";
import { isChangeId } from "@/lib/changes/once";

/**
 * What happened to a change that got no answer (Issue #168). A change that
 * never arrived is called off for good. A plain request rather than a server
 * action, because Next.js sends those one at a time, so this would wait behind
 * the very change it asks about. Runs as the signed-in person.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  if (!isChangeId(body?.id)) return answer(400, null);
  const ledger = await openLedger();
  const settled = ledger ? await ledger.settle(body.id) : null;
  return settled ? answer(200, settled) : answer(503, null);
}

function answer(status: number, body: object | null) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
