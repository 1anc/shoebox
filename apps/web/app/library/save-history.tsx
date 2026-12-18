"use client";

import { useEffect, useState } from "react";
import { Download, Globe, Monitor, Smartphone, type LucideIcon } from "lucide-react";
import { Icon } from "@shoebox/ui/icon";
import type { Device, SaveEntry } from "@/lib/rediscover/activity";
import { repeatSaves } from "./actions";
import { deviceLabel, saveTime } from "./save-history-format";
import type { LibraryBookmark } from "./types";

const deviceIcon: Record<Device, LucideIcon> = {
  android: Smartphone,
  extension: Monitor,
  web: Globe,
  import: Download,
};

/**
 * The Save history on the Details tab (spec 2.1): the first save, then each
 * later save of the same link, with date, time and where it came from. The
 * first save is the bookmark itself, so it shows at once; later saves load
 * when the tab opens. Most bookmarks are saved once.
 */
export function SaveHistory({ bookmark: b }: { bookmark: LibraryBookmark }) {
  const [later, setLater] = useState<SaveEntry[] | null | undefined>(undefined);
  useEffect(() => {
    let current = true;
    void repeatSaves(b.id).then((list) => {
      if (current) setLater(list);
    });
    return () => {
      current = false;
    };
  }, [b.id]);

  const entries: (SaveEntry & { first?: boolean })[] = [
    { at: b.savedAt, device: b.savedVia ?? "web", first: true },
    ...(later ?? []),
  ];
  return (
    <>
      <ul aria-label="Save history" className="flex flex-col">
        {entries.map((e, i) => (
          <li
            key={`${e.at}-${i}`}
            className="type-small flex min-h-control items-center gap-space-3 border-b border-line"
          >
            <Icon icon={deviceIcon[e.device]} />
            <span className="flex-1 tabular-nums" suppressHydrationWarning>
              {saveTime(e.at)}
            </span>
            <span className="type-meta text-ink-3">
              {deviceLabel[e.device]}
              {e.first ? " · first save" : null}
            </span>
          </li>
        ))}
      </ul>
      {later === null ? (
        <p className="type-meta text-ink-3">
          Couldn’t load later saves. Open the bookmark again to retry.
        </p>
      ) : null}
    </>
  );
}
