"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, FileUp, Undo2 } from "lucide-react";
import {
  countsPerCategory,
  planImport,
  readRaindropExport,
  type ImportPlan,
  type RaindropRow,
} from "@shoebox/core/import/raindrop";
import type { Json } from "@shoebox/db";
import { Button } from "@shoebox/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@shoebox/ui/components/dialog";
import { DangerButton, DangerDialogFooter } from "@shoebox/ui/shoebox/danger-button";
import { Icon } from "@shoebox/ui/icon";
import { Progress } from "@shoebox/ui/components/progress";
import {
  alreadySaved,
  importCheck,
  importProgress,
  queueImport,
  startImport,
  undoImport,
  uploadRows,
  type ImportCheck,
  type ImportProgress,
} from "./actions";
import { timeLeft } from "./time-left";

export type PastImport = {
  id: string;
  file_name: string;
  status: ImportProgress["status"];
  result: ImportProgress["result"];
  created_at: string;
};

type DryRun = {
  fileName: string;
  source: "raindrop_csv" | "raindrop_html";
  rows: RaindropRow[];
  plan: ImportPlan;
  /** Rows (first of their link) that the library already has: they merge. */
  alreadySaved: number;
};

type Step =
  | { at: "choose"; error?: string }
  | { at: "checking"; checked: number; total: number; since: number; now: number }
  | { at: "dry-run"; dry: DryRun; error?: string }
  | { at: "uploading"; dry: DryRun; sent: number; since: number; now: number }
  | {
      at: "importing";
      id: string;
      dry: DryRun | null;
      progress: ImportProgress | null;
      /** The first progress seen and when, to estimate the time left from. */
      first: { finished: number; at: number } | null;
      /** When the latest progress came in. */
      now: number;
    }
  | {
      at: "done";
      id: string;
      dry: DryRun | null;
      progress: ImportProgress;
      check: ImportCheck | null;
    };

const n = (x: number) => x.toLocaleString("en-GB");
/** "1 is" or "3 are". */
const are = (x: number) => `${n(x)} ${x === 1 ? "is" : "are"}`;
/** Rows per upload; keeps each request well under the server's size limit. */
const CHUNK = 200;
/** Links per "which of these do I have?" question. */
const ASK = 1000;

/** The dry run's numbers: every row is new, merged or skipped (spec 8.0 rule 4). */
function outcomes(dry: DryRun) {
  const { rows, toImport, sameLinkInFile, skipped } = dry.plan.counts;
  const fresh = toImport - dry.alreadySaved;
  const merged = sameLinkInFile + dry.alreadySaved;
  return { rows, fresh, merged, skipped, adds: fresh + merged + skipped === rows };
}

export function ImportFlow({ past, where }: { past: PastImport[]; where: "live" | "test" }) {
  const [step, setStep] = useState<Step>({ at: "choose" });
  const file = useRef<HTMLInputElement>(null);

  async function choose(chosen: File) {
    setStep({ at: "checking", checked: 0, total: 0, since: Date.now(), now: Date.now() });
    // Let the page show "Reading the file" before the reading takes the browser's attention.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const read = readRaindropExport(await chosen.text());
    if (!read.ok) return setStep({ at: "choose", error: read.error });
    if (!read.rows.length) return setStep({ at: "choose", error: "This file has no bookmarks." });
    const plan = planImport(read.rows);
    // Ask the library which links it already has, a few thousand at a time.
    const firsts = plan.items.filter((i) => i.action === "import" && i.same_link_as === null);
    const links = new Set<string>();
    const ids = new Set<string>();
    const since = Date.now();
    for (let i = 0; i < firsts.length; i += ASK) {
      setStep({ at: "checking", checked: i, total: firsts.length, since, now: Date.now() });
      const part = firsts.slice(i, i + ASK);
      const found = await alreadySaved(
        part.map((p) => p.normalized_url),
        part.flatMap((p) => (p.raindrop_id ? [p.raindrop_id] : [])),
      );
      if (!found.ok) return setStep({ at: "choose", error: found.error });
      found.links.forEach((l) => links.add(l));
      found.raindropIds.forEach((r) => ids.add(r));
    }
    const already = firsts.filter(
      (p) => links.has(p.normalized_url) || (p.raindrop_id !== null && ids.has(p.raindrop_id)),
    ).length;
    setStep({
      at: "dry-run",
      dry: {
        fileName: chosen.name,
        source: read.source,
        rows: read.rows,
        plan,
        alreadySaved: already,
      },
    });
  }

  async function run(dry: DryRun) {
    const o = outcomes(dry);
    const started = await startImport({
      source: dry.source,
      fileName: dry.fileName,
      rowCount: dry.rows.length,
      plan: {
        ...o,
        categories: Object.fromEntries(countsPerCategory(dry.plan)),
      } as NonNullable<Json>,
    });
    if (!started.ok) return setStep({ at: "dry-run", dry, error: started.error });
    const since = Date.now();
    for (let i = 0; i < dry.rows.length; i += CHUNK) {
      setStep({ at: "uploading", dry, sent: i, since, now: Date.now() });
      const chunk = dry.rows
        .slice(i, i + CHUNK)
        .map((row, k) => ({ row, planned: dry.plan.items[i + k]! }));
      const sent = await uploadRows(started.id, chunk);
      if (!sent.ok) return setStep({ at: "dry-run", dry, error: sent.error });
    }
    const queued = await queueImport(started.id);
    if (!queued.ok) return setStep({ at: "dry-run", dry, error: queued.error });
    setStep({ at: "importing", id: started.id, dry, progress: null, first: null, now: Date.now() });
  }

  // While importing, check every 2 seconds. The work itself runs on the server.
  const importingId = step.at === "importing" ? step.id : null;
  useEffect(() => {
    if (!importingId) return;
    let stop = false;
    const tick = async () => {
      const progress = await importProgress(importingId);
      if (stop || !("status" in progress)) return;
      if (progress.status === "done") {
        const check = await importCheck(importingId);
        setStep((s) =>
          s.at === "importing"
            ? {
                at: "done",
                id: s.id,
                dry: s.dry,
                progress,
                check: "sample" in check ? check : null,
              }
            : s,
        );
      } else {
        setStep((s) =>
          s.at === "importing"
            ? {
                ...s,
                progress,
                first: s.first ?? { finished: progress.finished, at: Date.now() },
                now: Date.now(),
              }
            : s,
        );
        timer = setTimeout(tick, 2000);
      }
    };
    let timer = setTimeout(tick, 500);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [importingId]);

  return (
    <div className="flex flex-col gap-space-6">
      <p className="type-small text-ink-2">
        {where === "test"
          ? "This copy of Shoebox uses the test library (staging). Nothing here touches your real library."
          : "This is your real library. Try the same file on a preview (the test library) first."}{" "}
        Nothing is written until you have seen a dry run, and every import can be undone.
      </p>

      {step.at === "choose" || step.at === "checking" ? (
        <section className="flex flex-col gap-space-3">
          <p className="type-body">
            In Raindrop, choose Settings › Backups › Export as CSV. The HTML export works too, but
            it has no excerpts.
          </p>
          <input
            ref={file}
            type="file"
            accept=".csv,.html,.htm,text/csv,text/html"
            className="sr-only"
            aria-label="Raindrop export file"
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              if (chosen) void choose(chosen);
              e.target.value = "";
            }}
          />
          <div>
            <Button disabled={step.at === "checking"} onClick={() => file.current?.click()}>
              <FileUp /> {step.at === "checking" ? "Reading the file…" : "Choose the export file"}
            </Button>
          </div>
          {step.at === "checking" ? (
            step.total ? (
              <ProgressLine
                label={`Checking which links you already have: ${n(step.checked)} of ${n(step.total)}`}
                done={step.checked}
                total={step.total}
                since={step.since}
                now={step.now}
              />
            ) : (
              <ProgressLine label="Reading the file…" done={0} total={0} since={0} now={0} />
            )
          ) : null}
          {step.at === "choose" && step.error ? (
            <p role="alert" className="type-small text-danger">
              {step.error}
            </p>
          ) : null}
        </section>
      ) : null}

      {step.at === "dry-run" || step.at === "uploading" ? (
        <DryRunView step={step} onRun={run} onCancel={() => setStep({ at: "choose" })} />
      ) : null}

      {step.at === "importing" ? (
        <section className="flex flex-col gap-space-2" aria-live="polite">
          <h2 className="type-heading">Importing…</h2>
          <ProgressLine
            label={
              step.progress
                ? `${n(step.progress.finished)} of ${n(step.progress.rows)} rows done`
                : "Starting…"
            }
            done={(step.progress?.finished ?? 0) - (step.first?.finished ?? 0)}
            total={(step.progress?.rows ?? 0) - (step.first?.finished ?? 0)}
            since={step.first?.at ?? step.now}
            now={step.now}
            bar={step.progress ? step.progress.finished / Math.max(1, step.progress.rows) : 0}
          />
          <p className="type-body">This runs on the server, so you can leave this page.</p>
        </section>
      ) : null}

      {step.at === "done" ? (
        <DoneView step={step} onUndone={() => setStep({ at: "choose" })} />
      ) : null}

      {past.length && step.at === "choose" ? <PastImports past={past} /> : null}
    </div>
  );
}

/**
 * A progress bar with a label and, once there is enough to go on, the time
 * left. With no total yet, the bar shows that work is going on.
 */
function ProgressLine({
  label,
  done,
  total,
  since,
  now,
  bar,
}: {
  label: string;
  done: number;
  total: number;
  since: number;
  now: number;
  /** The bar's fill (0 to 1), if it differs from done / total. */
  bar?: number;
}) {
  const fill = bar ?? (total ? done / total : 0);
  const left = timeLeft(done, total, now - since);
  return (
    <div className="flex max-w-md flex-col gap-space-1" aria-live="polite">
      <p className="type-small numbers-tabular">
        {label}
        {left ? ` · ${left}` : total ? " · Working out the time left…" : ""}
      </p>
      <Progress
        value={Math.round(fill * 100)}
        aria-label={label}
        className={total ? undefined : "animate-pulse"}
      />
    </div>
  );
}

function DryRunView({
  step,
  onRun,
  onCancel,
}: {
  step: Extract<Step, { at: "dry-run" } | { at: "uploading" }>;
  onRun: (dry: DryRun) => void;
  onCancel: () => void;
}) {
  const { dry } = step;
  const o = outcomes(dry);
  const categories = useMemo(
    () => [...countsPerCategory(dry.plan)].sort(([a], [b]) => a.localeCompare(b)),
    [dry],
  );
  const [allProblems, setAllProblems] = useState(false);
  const problems = allProblems ? dry.plan.problems : dry.plan.problems.slice(0, 20);
  return (
    <section className="flex flex-col gap-space-4" aria-label="Dry run">
      <div>
        <h2 className="type-heading">Dry run of {dry.fileName}</h2>
        <p className="type-meta text-ink-3">Nothing has been written yet.</p>
      </div>
      <p className="type-title">
        {n(o.rows)} found: {n(o.fresh)} new, {n(o.merged)} already saved
        {o.skipped ? `, ${n(o.skipped)} skipped` : ""}
      </p>
      <ul className="type-small flex flex-col gap-space-1 text-ink-2">
        <li>
          {are(dry.alreadySaved)} already in your library, and {are(dry.plan.counts.sameLinkInFile)}{" "}
          the same link twice in the file. These are merged: categories and notes are added, the
          earliest saved date is kept.
        </li>
        <li>
          {n(dry.plan.counts.inbox)} from Unsorted go to the Inbox. {n(dry.plan.counts.categories)}{" "}
          categories are used; ones you already have are reused.
        </li>
        <li>
          Tags, stars and highlights are kept with each row and are added once tags and favorites
          are built.
        </li>
      </ul>
      <p className="type-small flex items-center gap-space-2">
        {o.adds ? (
          <Icon icon={CircleCheck} className="text-success" />
        ) : (
          <Icon icon={CircleAlert} className="text-danger" />
        )}
        {n(o.fresh)} + {n(o.merged)} + {n(o.skipped)} = {n(o.fresh + o.merged + o.skipped)},{" "}
        {o.adds ? "matching" : "not matching"} the {n(o.rows)} rows in the file.
      </p>

      {dry.plan.problems.length ? (
        <section className="flex flex-col gap-space-2">
          <h3 className="type-section text-ink-3">
            Problems found ({n(dry.plan.problems.length)})
          </h3>
          <ul className="type-small flex flex-col gap-space-1">
            {problems.map((p, i) => (
              <li key={i}>
                Row {n(p.row)}: {p.message}
              </li>
            ))}
          </ul>
          {dry.plan.problems.length > problems.length ? (
            <div>
              <Button variant="ghost" size="sm" onClick={() => setAllProblems(true)}>
                Show all {n(dry.plan.problems.length)}
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}

      <details>
        <summary className="type-small cursor-pointer">Bookmarks per category in the file</summary>
        <ul className="type-small mt-space-2 flex flex-col gap-space-1">
          {categories.map(([path, count]) => (
            <li key={path} className="flex justify-between gap-space-3">
              <span>{path}</span>
              <span className="numbers-tabular text-ink-3">{n(count)}</span>
            </li>
          ))}
        </ul>
      </details>

      {step.at === "uploading" ? (
        <div className="flex flex-col gap-space-2" aria-live="polite">
          <ProgressLine
            label={`Uploading: ${n(step.sent)} of ${n(o.rows)} rows`}
            done={step.sent}
            total={o.rows}
            since={step.since}
            now={step.now}
          />
          <p className="type-body font-medium">
            Keep this page open until the upload finishes. After that, the import runs on the server
            and you can leave.
          </p>
        </div>
      ) : null}
      {step.at === "dry-run" && step.error ? (
        <p role="alert" className="type-small text-danger">
          {step.error}
        </p>
      ) : null}
      <div className="flex gap-space-2">
        <Button disabled={step.at === "uploading" || !o.adds} onClick={() => onRun(dry)}>
          {step.at === "uploading" ? "Uploading…" : `Import ${n(o.rows)} rows`}
        </Button>
        <Button variant="ghost" disabled={step.at === "uploading"} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

function DoneView({
  step,
  onUndone,
}: {
  step: Extract<Step, { at: "done" }>;
  onUndone: () => void;
}) {
  const { progress, dry } = step;
  // Null when the check couldn't run; it can be run again (Issue #117).
  const [check, setCheck] = useState(step.check);
  const [checking, setChecking] = useState(false);
  async function checkAgain() {
    setChecking(true);
    const again = await importCheck(step.id).catch(() => null);
    setChecking(false);
    if (again && "sample" in again) setCheck(again);
  }
  const r = progress.result;
  const expected = dry ? countsPerCategory(dry.plan) : null;
  // Only a check that ran can show a mismatch: without one, every category
  // would read "0 now", as if the import had lost them.
  const mismatches =
    expected && check
      ? [...expected].filter(([path, count]) => (check.categoryCounts[path] ?? 0) !== count)
      : [];
  return (
    <section className="flex flex-col gap-space-4" aria-label="Import finished">
      <div>
        <h2 className="type-heading">Import finished</h2>
        <p className="type-body">
          {n(r.imported ?? 0)} new, {n(r.merged ?? 0)} merged, {n(r.skipped ?? 0)} skipped, of{" "}
          {n(r.rows ?? 0)} rows.
        </p>
      </div>
      {expected && check ? (
        <p className="type-small flex items-center gap-space-2">
          {mismatches.length ? (
            <Icon icon={CircleAlert} className="text-danger" />
          ) : (
            <Icon icon={CircleCheck} className="text-success" />
          )}
          {mismatches.length
            ? `${n(mismatches.length)} categories hold a different number of bookmarks than the file says:`
            : `Count check: all ${n(expected.size)} categories hold the same number of bookmarks as in the file.`}
        </p>
      ) : null}
      {expected && !check ? (
        <div className="flex flex-wrap items-center gap-space-3">
          <p role="alert" className="type-small flex items-center gap-space-2">
            <Icon icon={CircleAlert} className="text-danger" />
            Couldn&apos;t run the count check, so it isn&apos;t known yet whether every category got
            its bookmarks. The import itself finished.
          </p>
          <Button size="sm" variant="outline" onClick={checkAgain} disabled={checking}>
            {checking ? "Checking…" : "Check again"}
          </Button>
        </div>
      ) : null}
      {mismatches.length ? (
        <ul className="type-small flex flex-col gap-space-1">
          {mismatches.map(([path, count]) => (
            <li key={path}>
              {path}: {n(count)} in the file, {n(check?.categoryCounts[path] ?? 0)} now
            </li>
          ))}
        </ul>
      ) : null}

      {check?.sample.length ? (
        <section className="flex flex-col gap-space-2" aria-label="Spot-check">
          <h3 className="type-section text-ink-3">Spot-check: {check.sample.length} random rows</h3>
          <ul className="flex flex-col gap-space-2">
            {check.sample.map((s) => (
              <li
                key={s.row}
                className="type-small grid grid-cols-2 gap-space-3 border-b border-line pb-space-2"
              >
                <span className="flex flex-col">
                  <span className="text-ink-3">Shoebox ({s.outcome})</span>
                  <b>{s.bookmark?.title || "(no title)"}</b>
                  <span className="text-ink-3">Saved {s.bookmark?.saved_at.slice(0, 10)}</span>
                </span>
                <span className="flex flex-col break-all">
                  <span className="text-ink-3">Row {n(s.row)} in the file</span>
                  <span>{s.raw.title}</span>
                  <span className="text-ink-3">
                    {s.raw.folder.join(" / ") || "Unsorted"} · {s.raw.created.slice(0, 10)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Undo (red) sits apart from Open, on the left (design decision 2026-12-19). */}
      <div className="flex flex-wrap justify-between gap-space-2">
        <UndoButton id={step.id} count={(r.imported ?? 0) + (r.merged ?? 0)} onUndone={onUndone} />
        <Button asChild>
          <Link href="/">Open the library</Link>
        </Button>
      </div>
    </section>
  );
}

function UndoButton({ id, count, onUndone }: { id: string; count: number; onUndone: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function undo() {
    setBusy(true);
    const done = await undoImport(id);
    setBusy(false);
    if (!done.ok) return setError(done.error);
    setOpen(false);
    onUndone();
  }
  return (
    <>
      <DangerButton onClick={() => setOpen(true)}>
        <Undo2 /> Undo this import
      </DangerButton>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Undo this import?</DialogTitle>
            <DialogDescription>
              The {n(count)} bookmarks it added or changed go back to how they were before: new ones
              and the categories it made are removed for good, merged ones lose what it added.
            </DialogDescription>
          </DialogHeader>
          {error ? (
            <p role="alert" className="type-small text-danger">
              {error}
            </p>
          ) : null}
          <DangerDialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <DangerButton final disabled={busy} onClick={() => void undo()}>
              Undo import
            </DangerButton>
          </DangerDialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function PastImports({ past }: { past: PastImport[] }) {
  const [list, setList] = useState(past);
  return (
    <section className="flex flex-col gap-space-2" aria-label="Earlier imports">
      <h2 className="type-section text-ink-3">Earlier imports</h2>
      <ul className="flex flex-col gap-space-2">
        {list.map((p) => (
          <li key={p.id} className="type-small flex items-center justify-between gap-space-3">
            <span>
              {p.file_name || "Raindrop file"} · {p.created_at.slice(0, 10)} ·{" "}
              {p.status === "done"
                ? `${n(p.result.imported ?? 0)} new, ${n(p.result.merged ?? 0)} merged, ${n(p.result.skipped ?? 0)} skipped`
                : p.status === "undone"
                  ? "undone"
                  : p.status === "uploading"
                    ? "upload not finished"
                    : "importing"}
            </span>
            {p.status === "done" ? (
              <UndoButton
                id={p.id}
                count={(p.result.imported ?? 0) + (p.result.merged ?? 0)}
                onUndone={() =>
                  setList((l) => l.map((x) => (x.id === p.id ? { ...x, status: "undone" } : x)))
                }
              />
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
