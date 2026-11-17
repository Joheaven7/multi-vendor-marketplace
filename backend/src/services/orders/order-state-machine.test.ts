import { describe, expect, it } from "vitest";
import { ORDER_ACTORS, ORDER_STATUSES, type OrderActor, type OrderStatus } from "../../models/order-types";
import {
  ORDER_TRANSITIONS,
  assertActorMayTransition,
  assertValidTransition,
  canActorTransition,
  deriveOrderStatus,
  isTerminalStatus,
  isValidTransition,
  releasesStock,
} from "./order-state-machine";

type Pair = [OrderStatus, OrderStatus];

describe("transitions", () => {
  it("allows every step of the happy path", () => {
    const path: OrderStatus[] = ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"];
    for (let i = 0; i < path.length - 1; i += 1) expect(isValidTransition(path[i], path[i + 1])).toBe(true);
  });

  it.each<Pair>([
    ["DELIVERED", "PROCESSING"],
    ["DELIVERED", "CANCELLED"],
    ["SHIPPED", "CANCELLED"],
    ["PROCESSING", "CANCELLED"],
    ["PENDING", "SHIPPED"],
    ["PENDING", "DELIVERED"],
    ["CONFIRMED", "PENDING"],
    ["CONFIRMED", "FAILED"],
    ["CANCELLED", "CONFIRMED"],
    ["FAILED", "PENDING"],
    ["PENDING", "PENDING"],
  ])("rejects %s -> %s", (from, to) => {
    expect(isValidTransition(from, to)).toBe(false);
    expect(() => assertValidTransition(from, to)).toThrow(`Cannot change an order from ${from} to ${to}`);
  });

  it("matches the table for every possible pair", () => {
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        expect(isValidTransition(from, to)).toBe(ORDER_TRANSITIONS[from].includes(to));
      }
    }
  });

  it("treats delivered, cancelled and failed as final", () => {
    for (const status of ["DELIVERED", "CANCELLED", "FAILED"] as const) {
      expect(isTerminalStatus(status)).toBe(true);
      expect(ORDER_TRANSITIONS[status]).toEqual([]);
    }
    expect(isTerminalStatus("PENDING")).toBe(false);
  });

  it("reports invalid changes as a 409", () => {
    try {
      assertValidTransition("DELIVERED", "PROCESSING");
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ statusCode: 409, code: "INVALID_TRANSITION" });
    }
  });

  it("gives stock back only when an order is cancelled or fails", () => {
    for (const status of ORDER_STATUSES) {
      expect(releasesStock(status)).toBe(status === "CANCELLED" || status === "FAILED");
    }
  });
});

describe("who may make which change", () => {
  const allowed: Record<Exclude<OrderActor, "ADMIN">, Pair[]> = {
    SYSTEM: [
      ["PENDING", "CONFIRMED"],
      ["PENDING", "FAILED"],
      ["PENDING", "CANCELLED"],
    ],
    CUSTOMER: [
      ["PENDING", "CANCELLED"],
      ["CONFIRMED", "CANCELLED"],
    ],
    SELLER: [
      ["PENDING", "CONFIRMED"],
      ["CONFIRMED", "PROCESSING"],
      ["PROCESSING", "SHIPPED"],
      ["SHIPPED", "DELIVERED"],
    ],
  };

  it.each(["SYSTEM", "CUSTOMER", "SELLER"] as const)("%s can only make its own changes", (actor) => {
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        const expected = allowed[actor].some(([f, t]) => f === from && t === to);
        expect(canActorTransition(actor, from, to), `${actor}: ${from} -> ${to}`).toBe(expected);
      }
    }
  });

  it("lets an admin make every valid change, and no invalid one", () => {
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        expect(canActorTransition("ADMIN", from, to)).toBe(isValidTransition(from, to));
      }
    }
  });

  it("never lets anyone make an invalid change", () => {
    for (const actor of ORDER_ACTORS) {
      expect(canActorTransition(actor, "DELIVERED", "PROCESSING")).toBe(false);
    }
  });

  it("explains why a change is refused", () => {
    // A valid change the actor may not make: 403.
    expect(() => assertActorMayTransition("SELLER", "PENDING", "CANCELLED")).toThrow(/cannot change/i);
    try {
      assertActorMayTransition("CUSTOMER", "CONFIRMED", "PROCESSING");
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ statusCode: 403, code: "TRANSITION_NOT_ALLOWED" });
    }

    // An impossible change: 409, even for an admin.
    try {
      assertActorMayTransition("ADMIN", "DELIVERED", "PROCESSING");
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ statusCode: 409, code: "INVALID_TRANSITION" });
    }

    expect(() => assertActorMayTransition("SELLER", "SHIPPED", "DELIVERED")).not.toThrow();
  });
});

describe("deriveOrderStatus", () => {
  it.each<[OrderStatus[], OrderStatus]>([
    [["PENDING", "PENDING"], "PENDING"],
    [["PENDING", "CONFIRMED"], "PENDING"],
    [["CONFIRMED", "SHIPPED"], "CONFIRMED"],
    [["PROCESSING", "DELIVERED"], "PROCESSING"],
    [["SHIPPED", "DELIVERED"], "SHIPPED"],
    [["DELIVERED", "DELIVERED"], "DELIVERED"],
    [["DELIVERED", "CANCELLED"], "DELIVERED"],
    [["PENDING", "CANCELLED"], "PENDING"],
    [["CANCELLED", "CANCELLED"], "CANCELLED"],
    [["FAILED", "FAILED"], "FAILED"],
    [["CANCELLED", "FAILED"], "CANCELLED"],
    [["SHIPPED"], "SHIPPED"],
  ])("%j gives %s", (statuses, expected) => {
    expect(deriveOrderStatus(statuses)).toBe(expected);
  });

  it("does not depend on the order of the seller orders", () => {
    expect(deriveOrderStatus(["DELIVERED", "PENDING", "SHIPPED"])).toBe("PENDING");
    expect(deriveOrderStatus(["SHIPPED", "PENDING", "DELIVERED"])).toBe("PENDING");
  });

  it("refuses an order with no seller orders", () => {
    expect(() => deriveOrderStatus([])).toThrow();
  });
});