import { describe, expect, it } from "vitest";
import { snapshotRetryDelays, snapshotUpdate } from "../src/archive";

const now = new Date("2026-12-15T06:00:00Z");
const hoursLater = (iso: string | null | undefined) =>
  (new Date(iso ?? 0).getTime() - now.getTime()) / 3_600_000;

describe("snapshot results (spec 8.3)", () => {
  it("records a finished copy with its file, size and checksum", () => {
    const update = snapshotUpdate(
      {
        ok: true,
        storageKey: "o/snapshots/b/s.html",
        size: 1234,
        checksum: "abc",
        capturedAt: now,
      },
      1,
      now,
    );
    expect(update).toEqual({
      status: "done",
      storage_key: "o/snapshots/b/s.html",
      size: 1234,
      checksum: "abc",
      captured_at: now.toISOString(),
      error: null,
    });
  });

  it("waits 4 hours, then a day, then 3 days, then gives up", () => {
    const fail = { ok: false as const, error: "Timed out" };
    expect(hoursLater(snapshotUpdate(fail, 1, now).run_after)).toBe(4);
    expect(hoursLater(snapshotUpdate(fail, 2, now).run_after)).toBe(24);
    expect(hoursLater(snapshotUpdate(fail, 3, now).run_after)).toBe(72);
    expect(snapshotUpdate(fail, 1, now).status).toBe("waiting");
    expect(snapshotUpdate(fail, snapshotRetryDelays.length + 1, now)).toEqual({
      status: "failed",
      error: "Timed out",
    });
  });

  it("doesn't retry when trying again can't help", () => {
    const update = snapshotUpdate({ ok: false, error: "Blocked", final: true }, 1, now);
    expect(update).toEqual({ status: "failed", error: "Blocked" });
  });

  it("keeps error messages short", () => {
    const update = snapshotUpdate({ ok: false, error: "x".repeat(2000) }, 1, now);
    expect(update.error).toHaveLength(500);
  });
});
