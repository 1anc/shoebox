// Tests for scripts/text-only.mjs. Run: node --test scripts/text-only.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { isText, textOnly } from "./text-only.mjs";

const script = fileURLToPath(new URL("./text-only.mjs", import.meta.url));

/** A small repository where main has moved on and a pull request is merged in, as on GitHub. */
function pullRequest(t, change) {
  const dir = mkdtempSync(join(tmpdir(), "text-only-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
      cwd: dir,
      stdio: "pipe",
    });
  const write = (path, text) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  const commit = () => {
    git("add", "-A");
    git("commit", "-q", "--allow-empty", "-m", "change");
  };
  git("init", "-q", "-b", "main");
  for (const path of ["CLAUDE.md", "docs/spec.md", "app/notes.md", "app/page.ts"]) {
    write(path, `${path}\n`);
  }
  commit();
  git("checkout", "-q", "-b", "pr");
  change({ write, commit, move: (a, b) => renameSync(join(dir, a), join(dir, b)), dir });
  commit();
  git("checkout", "-q", "main");
  write("app/other.ts", "someone else's change on main\n");
  commit();
  git("merge", "-q", "--no-ff", "-m", "merge", "pr");
  return dir;
}

test("only .md files in docs/ and the main CLAUDE.md count as text", () => {
  for (const path of ["CLAUDE.md", "docs/spec.md", "docs/lessons/2026-12-24-0130-a.md"]) {
    assert.ok(isText(path), path);
  }
  for (const path of [
    "README.md",
    "apps/web/CLAUDE.md",
    "apps/docs/spec.md",
    "tests/golden/README.md",
    "docs/script.mjs",
    "docs/data.json",
    ".github/workflows/ci.yml",
    "scripts/text-only.mjs",
  ]) {
    assert.ok(!isText(path), path);
  }
});

test("a text-only pull request, even when main has newer code", (t) => {
  const dir = pullRequest(t, ({ write }) => {
    write("CLAUDE.md", "new rule\n");
    write("docs/größe und mehr.md", "new page\n");
  });
  assert.equal(textOnly(dir), true);
  assert.equal(
    execFileSync("node", [script], { cwd: dir, encoding: "utf8" }),
    "text_only=true\n",
    "exactly the line CI reads",
  );
});

test("text and code together run everything", (t) => {
  const dir = pullRequest(t, ({ write }) => {
    write("docs/spec.md", "new\n");
    write("app/page.ts", "new\n");
  });
  assert.equal(textOnly(dir), false);
});

test("code in an earlier commit still counts after a text-only commit", (t) => {
  const dir = pullRequest(t, ({ write, commit }) => {
    write("app/page.ts", "new\n");
    commit();
    write("docs/spec.md", "new\n");
  });
  assert.equal(textOnly(dir), false);
});

test("a file moved out of the app into docs/ runs everything", (t) => {
  const dir = pullRequest(t, ({ move }) => move("app/notes.md", "docs/notes.md"));
  assert.equal(textOnly(dir), false);
});

test("a deleted app file runs everything", (t) => {
  const dir = pullRequest(t, ({ dir }) => rmSync(join(dir, "app/page.ts")));
  assert.equal(textOnly(dir), false);
});

test("any doubt runs everything: nothing changed, no merge commit, no repository", (t) => {
  assert.equal(textOnly(pullRequest(t, () => {})), false, "nothing changed");
  const dir = pullRequest(t, ({ write }) => write("docs/spec.md", "new\n"));
  execFileSync("git", ["checkout", "-q", "HEAD^2"], { cwd: dir, stdio: "pipe" });
  assert.equal(textOnly(dir), false, "no merge commit");
  rmSync(join(dir, ".git"), { recursive: true });
  assert.equal(textOnly(dir), false, "no repository");
});
