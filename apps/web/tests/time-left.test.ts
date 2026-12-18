import { describe, expect, it } from "vitest";
import { timeLeft } from "../app/import/time-left";

describe("timeLeft", () => {
  it("waits until there is something to go on", () => {
    expect(timeLeft(0, 100, 5000)).toBeNull();
    expect(timeLeft(10, 100, 1000)).toBeNull();
    expect(timeLeft(100, 100, 9000)).toBeNull();
  });
  it("gives seconds, then minutes", () => {
    expect(timeLeft(90, 100, 9000)).toBe("A few seconds left");
    expect(timeLeft(50, 100, 30_000)).toBe("About 30 seconds left");
    expect(timeLeft(10, 100, 10_000)).toBe("About 2 minutes left");
    expect(timeLeft(50, 100, 60_000)).toBe("About 1 minute left");
  });
});
