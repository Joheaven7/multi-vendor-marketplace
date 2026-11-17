import { describe, expect, it } from "vitest";
import {
  allocateOrderNumber,
  ensureOrderCounter,
  indexToLetters,
  sellerOrderNumber,
} from "../services/orders/order-number";
import { runInTransaction } from "../utils/transaction";

const next = () => runInTransaction((session) => allocateOrderNumber(session));

describe("order numbers", () => {
  it("starts at 1001 and counts up", async () => {
    await ensureOrderCounter();

    expect(await next()).toBe("1001");
    expect(await next()).toBe("1002");
    expect(await next()).toBe("1003");
  });

  it("keeps counting when the counter is ensured again", async () => {
    await ensureOrderCounter();
    await next();
    await ensureOrderCounter();
    await ensureOrderCounter();

    expect(await next()).toBe("1002");
  });

  it("can be ensured by several requests at the same time", async () => {
    await Promise.all(Array.from({ length: 5 }, () => ensureOrderCounter()));
    expect(await next()).toBe("1001");
  });

  it("never gives the same number to two simultaneous orders", async () => {
    await ensureOrderCounter();

    const numbers = await Promise.all(Array.from({ length: 8 }, () => next()));

    expect(new Set(numbers).size).toBe(8);
    expect(numbers.map(Number).sort((a, b) => a - b)).toEqual([
      1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008,
    ]);
  });

  it("does not use up a number when the transaction is rolled back", async () => {
    await ensureOrderCounter();

    await expect(
      runInTransaction(async (session) => {
        await allocateOrderNumber(session);
        throw new Error("the order could not be created");
      }),
    ).rejects.toThrow("the order could not be created");

    expect(await next()).toBe("1001");
  });

  it("fails clearly when the counter was never created", async () => {
    await expect(next()).rejects.toThrow(/ensureOrderCounter/);
  });
});

describe("seller order numbers", () => {
  it("names seller orders A, B, C... and carries on with AA after Z", () => {
    expect(indexToLetters(0)).toBe("A");
    expect(indexToLetters(1)).toBe("B");
    expect(indexToLetters(25)).toBe("Z");
    expect(indexToLetters(26)).toBe("AA");
    expect(indexToLetters(27)).toBe("AB");
    expect(indexToLetters(51)).toBe("AZ");
    expect(indexToLetters(52)).toBe("BA");
  });

  it("builds the seller order number from the parent", () => {
    expect(sellerOrderNumber("1001", 0)).toBe("1001-A");
    expect(sellerOrderNumber("1001", 2)).toBe("1001-C");
    expect(sellerOrderNumber("1042", 26)).toBe("1042-AA");
  });
});