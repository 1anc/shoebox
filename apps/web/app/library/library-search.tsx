"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { noFilters, takeShortcuts, type Filters } from "@shoebox/core/search/filters";
import { SearchField } from "@shoebox/ui/shoebox/search-field";

/** Wait after the last keystroke before asking the server (spec 5: results while typing). */
const DEBOUNCE_MS = 150;

/**
 * The library search box. The words go into the address (?q=), so a search
 * survives a reload and can be shared between tabs. "/" jumps to it on desktop.
 * Filters in the address stay as they are. Typing a finished "r/Name" or a
 * year turns it into a filter chip (spec 5.2) through `onShortcut`.
 */
export function LibrarySearch({
  onType,
  filters = noFilters,
  onSearch,
  onShortcut,
}: {
  onType?: (value: string) => void;
  /** The filters on now (what the chips show), which a shortcut adds to. */
  filters?: Filters;
  /** Changes the words in the address, keeping the filters on screen. */
  onSearch?: (q: string) => void;
  onShortcut?: (filters: Filters, rest: string) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(params.get("q") ?? "");
  const input = useRef<HTMLInputElement>(null);
  // The words last sent to the address, by typing or with a shortcut.
  const sent = useRef(params.get("q") ?? "");
  const search = useRef(onSearch);
  useEffect(() => {
    search.current = onSearch;
  });
  // While the server finds the results, the box shows a spinner.
  const [loading, startLoading] = useTransition();
  const waiting = value.trim() !== (params.get("q") ?? "");

  useEffect(() => {
    const timer = setTimeout(() => {
      const q = value.trim();
      if (q === sent.current) return;
      sent.current = q;
      if (search.current) {
        search.current(q);
        return;
      }
      const next = new URLSearchParams(params);
      if (q) next.set("q", q);
      else next.delete("q");
      const query = next.toString();
      startLoading(() => {
        router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
      });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value, params, pathname, router]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing =
        e.target instanceof HTMLElement && e.target.closest("input, textarea, [contenteditable]");
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        input.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <SearchField
      ref={input}
      value={value}
      onValueChange={(v) => {
        const taken = onShortcut ? takeShortcuts(v, filters) : null;
        if (taken && onShortcut) {
          sent.current = taken.rest.trim();
          setValue(taken.rest);
          onType?.(taken.rest);
          onShortcut(taken.filters, taken.rest.trim());
          return;
        }
        setValue(v);
        onType?.(v);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || !onShortcut) return;
        const taken = takeShortcuts(value, filters, true);
        if (!taken) return;
        sent.current = taken.rest.trim();
        setValue(taken.rest);
        onType?.(taken.rest);
        onShortcut(taken.filters, taken.rest.trim());
      }}
      placeholder="Search titles, notes and links"
      shortcut="/"
      label="Search the library"
      busy={waiting || loading}
    />
  );
}
