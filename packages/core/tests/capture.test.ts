import { describe, expect, it } from "vitest";
import { mergeNote, newItemFromPage, newItemFromShare, newItemFromText } from "../src/capture";

describe('"+ New" (NAV-1)', () => {
  it("a link becomes a bookmark with an empty note", () => {
    const item = newItemFromText("https://www.nature.com/articles/x?utm_source=feed");
    expect(item).toMatchObject({
      url: "https://www.nature.com/articles/x",
      original_url: "https://www.nature.com/articles/x?utm_source=feed",
      normalized_url: "nature.com/articles/x",
      note: "",
      type: "other",
      site_name: "nature.com",
      processing_state: "pending",
    });
  });

  it("text becomes a text note titled by its first line", () => {
    const item = newItemFromText("Gift ideas for Mum\nThe blue scarf");
    expect(item).toMatchObject({
      url: "",
      title: "Gift ideas for Mum",
      note: "Gift ideas for Mum\nThe blue scarf",
      type: "note",
      // Bug #71: a note has no details to fetch, so it never says "Getting details".
      processing_state: "done",
    });
  });

  it("a link with text becomes a bookmark whose note is the text", () => {
    const item = newItemFromText("Try the fridge method https://example.com/starter in January");
    expect(item).toMatchObject({
      url: "https://example.com/starter",
      note: "Try the fridge method in January",
    });
  });

  it("with several links, the first is saved and the rest stay in the note", () => {
    const item = newItemFromText("https://a.example/1 also https://b.example/2");
    expect(item?.url).toBe("https://a.example/1");
    expect(item?.note).toBe("also https://b.example/2");
  });

  it("guesses Reddit and video links from the address", () => {
    expect(newItemFromText("https://old.reddit.com/r/homelab/comments/1ab/x/")?.type).toBe(
      "reddit",
    );
    expect(newItemFromText("https://youtu.be/dQw4w9WgXcQ")?.type).toBe("video");
  });

  it("saves nothing for empty input", () => {
    expect(newItemFromText("  \n ")).toBeNull();
  });

  it("keeps emoji and umlauts in notes", () => {
    expect(newItemFromText("Bäckerei 🥐 am Eck")?.title).toBe("Bäckerei 🥐 am Eck");
  });
});

// Bug #73: saving a link that's already saved dropped the new note.
describe("saving an already-saved link again (spec 2.1)", () => {
  it("adds the new note text below the old note", () => {
    expect(mergeNote("First thoughts", "Second look")).toBe("First thoughts\n\nSecond look");
    expect(mergeNote("", "Second look")).toBe("Second look");
  });

  it("changes nothing when there's no new text, or the same text again", () => {
    expect(mergeNote("First thoughts", "")).toBeNull();
    expect(mergeNote("First thoughts\n\nSecond look", "Second look")).toBeNull();
  });
});

describe("saving a page from the extension (spec 2.2)", () => {
  it("keeps the tab's title and cleans the link", () => {
    const item = newItemFromPage(
      "https://www.nature.com/articles/x?utm_source=feed",
      "  A  title ",
    );
    expect(item).toMatchObject({
      url: "https://www.nature.com/articles/x",
      original_url: "https://www.nature.com/articles/x?utm_source=feed",
      normalized_url: "nature.com/articles/x",
      title: "A title",
      note: "",
      type: "other",
      processing_state: "pending",
    });
  });

  it("leaves the title for the background job when the tab shows only the address", () => {
    expect(newItemFromPage("https://example.com/a", "https://example.com/a")?.title).toBe("");
    expect(newItemFromPage("https://example.com/a", "")?.title).toBe("");
  });

  it("knows Reddit posts", () => {
    expect(newItemFromPage("https://www.reddit.com/r/example/comments/1abcde/x/", "x")?.type).toBe(
      "reddit",
    );
  });

  it("refuses browser pages that aren't web pages", () => {
    expect(newItemFromPage("vivaldi://settings", "Settings")).toBeNull();
    expect(newItemFromPage("chrome-extension://abc/popup.html", "Shoebox")).toBeNull();
    expect(newItemFromPage("about:blank", "")).toBeNull();
  });
});

describe("sharing from another Android app (spec 2.1)", () => {
  it("SAVE-11: 'Title https://…' with the same title as subject saves the title, with an empty note", () => {
    const item = newItemFromShare(
      "How to fold a fitted sheet https://youtu.be/abc123?si=xyz",
      "How to fold a fitted sheet",
    );
    expect(item?.title).toBe("How to fold a fitted sheet");
    expect(item?.note).toBe("");
    expect(item?.type).toBe("video");
  });

  it("a bare link with a subject uses the subject as the title", () => {
    const item = newItemFromShare("https://www.nature.com/articles/x", "A paper about moss");
    expect(item?.title).toBe("A paper about moss");
    expect(item?.note).toBe("");
  });

  it("other text around the link stays in the note, as with + New", () => {
    const item = newItemFromShare("Look at this https://example.com/a", "Example page");
    expect(item?.title).toBe("");
    expect(item?.note).toBe("Look at this");
  });

  it("text with no link is a text note (NOTE-1)", () => {
    const item = newItemFromShare("Buy rye flour\nand salt", "ignored subject");
    expect(item?.type).toBe("note");
    expect(item?.title).toBe("Buy rye flour");
  });

  it("a subject that is just the link isn't used as a title", () => {
    const item = newItemFromShare("https://example.com/a", "https://example.com/a");
    expect(item?.title).toBe("");
  });

  it("saves nothing for an empty share", () => {
    expect(newItemFromShare("   ", "Title")).toBeNull();
  });
});
