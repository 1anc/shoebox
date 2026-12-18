import type { Device } from "@/lib/rediscover/activity";

/** Where a save came from, as the Save history names it (spec 2.1). */
export const deviceLabel: Record<Device, string> = {
  android: "Phone",
  extension: "Vivaldi extension",
  web: "Web app",
  import: "Imported",
};

/**
 * "15 Dec, 08:12" in the viewer's time zone, with the year when it isn't the
 * current one ("2 Jan 2019, 08:12"), so old imported saves read correctly.
 */
export function saveTime(iso: string, now: Date = new Date(), timeZone?: string): string {
  const at = new Date(iso);
  const year = (d: Date) =>
    new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone }).format(d);
  return at.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: year(at) === year(now) ? undefined : "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  });
}
