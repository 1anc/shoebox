import { describe, expect, it } from "vitest";
import type { PhoneState } from "../src/phone";
import { libraryAddress, startView, waitingLine } from "../src/start-screen";
import { LIVE_SITE, shoeboxSite } from "../site";

const state = (over: Partial<PhoneState> = {}): PhoneState => ({
  connected: false,
  site: LIVE_SITE,
  email: "",
  waiting: 0,
  connecting: false,
  error: "",
  ...over,
});

describe("the app's start screen (spec 10)", () => {
  it("asks to connect until the phone is connected", () => {
    expect(startView(state(), true)).toBe("connect");
    expect(startView(state(), false)).toBe("connect");
  });

  it("shows progress while a connect link is used", () => {
    expect(startView(state({ connecting: true }), true)).toBe("connecting");
  });

  it("opens the library once connected, and says so when offline", () => {
    expect(startView(state({ connected: true }), true)).toBe("library");
    expect(startView(state({ connected: true }), false)).toBe("offline");
  });

  it("counts saves still on the phone (SAVE-2)", () => {
    expect(waitingLine(0, true)).toBeNull();
    expect(waitingLine(1, true)).toBe(
      "1 save is kept on this phone and will upload when you're back online.",
    );
    expect(waitingLine(3, false)).toBe(
      "3 saves are kept on this phone and will upload once the app is connected.",
    );
  });
});

describe("the Shoebox address a build uses", () => {
  it("is live unless a test build names a preview", () => {
    expect(shoeboxSite({})).toBe(LIVE_SITE);
    expect(shoeboxSite({ SHOEBOX_SITE: "https://example.vercel.app/" })).toBe(
      "https://example.vercel.app",
    );
  });

  it("refuses an address that isn't https", () => {
    expect(() => shoeboxSite({ SHOEBOX_SITE: "http://example.com" })).toThrow();
  });
});

describe("opening one bookmark from the save sheet (#7)", () => {
  it("opens the library with the bookmark the sheet asked for", () => {
    expect(libraryAddress(state({ site: "https://shoebox.example" }))).toBe(
      "https://shoebox.example",
    );
    expect(libraryAddress(state({ site: "https://shoebox.example", open: "" }))).toBe(
      "https://shoebox.example",
    );
    expect(libraryAddress(state({ site: "https://shoebox.example", open: "0193-ab cd" }))).toBe(
      "https://shoebox.example/?open=0193-ab%20cd",
    );
  });
});
