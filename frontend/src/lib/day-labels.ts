const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** "2026-11-12" -> "12 Nov". The key is already an Ethiopian calendar day, so no time zone maths is needed. */
export function formatDayKey(key: string): string {
  return dayFormat.format(new Date(`${key}T00:00:00Z`));
}