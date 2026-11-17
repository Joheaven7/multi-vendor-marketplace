import { describe, expect, it } from "vitest";
import { calculateCommission } from "./commission.service";

describe("calculateCommission", () => {
  it("matches the example in the business rules", () => {
    expect(calculateCommission(10_000, 10)).toEqual({
      orderAmount: 10_000,
      ratePercent: 10,
      commissionAmount: 1_000,
      sellerEarnings: 9_000,
    });
  });

  it.each([
    [999, 10, 100, 899], // 99.9 rounds up
    [5, 10, 1, 4], // 0.5 rounds half up
    [15, 10, 2, 13], // 1.5 rounds half up
    [10_001, 12.5, 1_250, 8_751], // 1250.125 rounds down
    [2_300, 8, 184, 2_116],
    [1, 10, 0, 1], // 0.1 rounds to nothing
  ])("%i ETB at %f%% gives %i commission and %i for the seller", (amount, rate, commission, earnings) => {
    expect(calculateCommission(amount, rate)).toMatchObject({
      commissionAmount: commission,
      sellerEarnings: earnings,
    });
  });

  it("handles the edges", () => {
    expect(calculateCommission(0, 10)).toMatchObject({ commissionAmount: 0, sellerEarnings: 0 });
    expect(calculateCommission(5_000, 0)).toMatchObject({ commissionAmount: 0, sellerEarnings: 5_000 });
    expect(calculateCommission(5_000, 50)).toMatchObject({ commissionAmount: 2_500, sellerEarnings: 2_500 });
  });

  it("always adds up exactly, whatever the amount and rate", () => {
    for (const rate of [0, 5, 10, 12.5, 33.33, 50]) {
      for (let amount = 0; amount <= 3_000; amount += 7) {
        const result = calculateCommission(amount, rate);
        expect(result.commissionAmount + result.sellerEarnings).toBe(amount);
        expect(result.commissionAmount).toBeGreaterThanOrEqual(0);
        expect(result.commissionAmount).toBeLessThanOrEqual(amount);
        expect(Number.isInteger(result.commissionAmount)).toBe(true);
      }
    }
  });

  it("rejects values that make no sense", () => {
    expect(() => calculateCommission(100.5, 10)).toThrow(RangeError);
    expect(() => calculateCommission(-1, 10)).toThrow(RangeError);
    expect(() => calculateCommission(100, -1)).toThrow(RangeError);
    expect(() => calculateCommission(100, 51)).toThrow(RangeError);
    expect(() => calculateCommission(100, Number.NaN)).toThrow(RangeError);
  });
});