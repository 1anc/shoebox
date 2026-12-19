import { describe, expect, it } from "vitest";
import { asOwner, type AdminClient } from "../src/as-owner";

/** A stand-in for the Supabase client that records every call. */
function recorder() {
  const calls: unknown[][] = [];
  const chain: Record<string, (...args: unknown[]) => unknown> = {};
  for (const name of ["from", "select", "update", "insert", "eq", "rpc"]) {
    chain[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return chain;
    };
  }
  return { client: chain as unknown as AdminClient, calls };
}

describe("asOwner (architecture pattern 10, MU-1)", () => {
  it("limits reads to the owner", () => {
    const { client, calls } = recorder();
    asOwner(client, "owner-a").select("bookmarks", "id, url");
    expect(calls).toContainEqual(["eq", "owner_id", "owner-a"]);
  });

  it("limits changes to the owner, even if the change names another owner", () => {
    const { client, calls } = recorder();
    asOwner(client, "owner-a").update("bookmarks", { title: "x", owner_id: "owner-b" });
    expect(calls).toContainEqual(["update", { title: "x" }]);
    expect(calls).toContainEqual(["eq", "owner_id", "owner-a"]);
  });

  it("stamps new rows with the owner", () => {
    const { client, calls } = recorder();
    asOwner(client, "owner-a").insert("jobs", { type: "fetch_details" });
    expect(calls).toContainEqual(["insert", { type: "fetch_details", owner_id: "owner-a" }]);
  });

  it("stamps every row of a batch with the owner", () => {
    const { client, calls } = recorder();
    asOwner(client, "owner-a").insertMany("jobs", [
      { type: "fetch_details" },
      { type: "read_page", owner_id: "owner-b" } as never,
    ]);
    expect(calls).toContainEqual([
      "insert",
      [
        { type: "fetch_details", owner_id: "owner-a" },
        { type: "read_page", owner_id: "owner-a" },
      ],
    ]);
  });

  it("runs owner-scoped database functions for the owner only", () => {
    const { client, calls } = recorder();
    asOwner(client, "owner-a").rpc("import_raindrop_batch", {
      target_import: "i",
      max_rows: 5,
      owner: "owner-b",
    } as never);
    expect(calls).toContainEqual([
      "rpc",
      "import_raindrop_batch",
      { target_import: "i", max_rows: 5, owner: "owner-a" },
    ]);
  });

  it("refuses to run without an owner", () => {
    const { client } = recorder();
    expect(() => asOwner(client, "")).toThrow();
  });
});
