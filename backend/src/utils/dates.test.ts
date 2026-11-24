import { describe, expect, it } from "vitest";
import { addisDayKey, lastDays, startOfAddisDay } from "./dates";

describe("Ethiopian days", () => {
  it("starts a day at 21:00 UTC of the day before", () => {
    // 01:00 on 11 Nov in Addis Ababa is 22:00 UTC on 10 Nov.
    const start = startOfAddisDay(new Date("2026-11-10T22:00:00Z"));
    expect(start.toISOString()).toBe("2026-11-10T21:00:00.000Z");
  });

  it("changes day exactly at local midnight", () => {
    expect(addisDayKey(new Date("2026-11-10T20:59:59Z"))).toBe("2026-11-10"); // 23:59:59 in Addis
    expect(addisDayKey(new Date("2026-11-10T21:00:00Z"))).toBe("2026-11-11"); // 00:00:00 in Addis
    expect(addisDayKey(new Date("2026-11-11T12:00:00Z"))).toBe("2026-11-11");
  });

  it("lists the last days, oldest first, ending today", () => {
    const { from, keys } = lastDays(3, new Date("2026-11-11T10:00:00Z"));

    expect(keys).toEqual(["2026-11-09", "2026-11-10", "2026-11-11"]);
    expect(from.toISOString()).toBe("2026-11-08T21:00:00.000Z");
  });

  it("covers month ends", () => {
    const { keys } = lastDays(4, new Date("2026-12-02T09:00:00Z"));
    expect(keys).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
  });

  it("gives as many keys as days", () => {
    expect(lastDays(90).keys).toHaveLength(90);
    expect(new Set(lastDays(90).keys).size).toBe(90);
  });
});