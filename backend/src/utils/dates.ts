/** The marketplace works in Ethiopian time: "today's sales" means today in Jimma, not in UTC. */
export const ADDIS_TIMEZONE = "Africa/Addis_Ababa";

const DAY_MS = 24 * 60 * 60 * 1000;
/** UTC+3, and Ethiopia has no daylight saving time. */
const ADDIS_OFFSET_MS = 3 * 60 * 60 * 1000;

/** The instant at which the Ethiopian day containing `date` began. */
export function startOfAddisDay(date: Date): Date {
  const shifted = date.getTime() + ADDIS_OFFSET_MS;
  return new Date(Math.floor(shifted / DAY_MS) * DAY_MS - ADDIS_OFFSET_MS);
}

/** "2026-11-11": the Ethiopian calendar day (Gregorian) that `date` falls on. */
export function addisDayKey(date: Date): string {
  return new Date(date.getTime() + ADDIS_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * The last `days` Ethiopian days, today included: when the period starts, and one key per day,
 * oldest first.
 */
export function lastDays(days: number, now: Date = new Date()): { from: Date; keys: string[] } {
  const from = new Date(startOfAddisDay(now).getTime() - (days - 1) * DAY_MS);
  const keys = Array.from({ length: days }, (_, index) => addisDayKey(new Date(from.getTime() + index * DAY_MS)));
  return { from, keys };
}