import { after, NextResponse } from "next/server";
import { createAdmin } from "@/lib/jobs/admin";
import { isJobClockCall } from "@/lib/jobs/clock";
import { runDueJobs } from "@/lib/jobs/worker";

/**
 * Called by the job clock (Supabase Cron) when a job is due (Issue #61). It
 * needs the secret the database made (architecture pattern 12). It answers
 * at once and runs the jobs afterwards, so the clock's call never waits.
 */
export async function POST(request: Request) {
  const admin = createAdmin();
  if (!admin) return NextResponse.json({ error: "No database here" }, { status: 503 });
  if (!(await isJobClockCall(admin, request.headers.get("authorization")))) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  after(async () => {
    const ran = await runDueJobs(admin).catch((err: unknown) => {
      console.error("Job worker failed", err);
      return 0;
    });
    console.log(`Job clock: ran ${ran} job(s)`);
  });
  return NextResponse.json({ started: true }, { status: 202 });
}
