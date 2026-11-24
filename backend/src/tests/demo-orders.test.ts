import { describe, expect, it } from "vitest";
import { Commission } from "../models/Commission";
import { Counter } from "../models/Counter";
import { Order } from "../models/Order";
import { Payment } from "../models/Payment";
import { ProductVariant } from "../models/ProductVariant";
import { SellerOrder } from "../models/SellerOrder";
import { User } from "../models/User";
import { DEMO_CUSTOMER } from "../scripts/demo-data";
import { seedDemoOrders, verifyDemoOrders } from "../scripts/demo-orders";
import { resetDemoData, seedDemoData } from "../scripts/demo-seed";

const DAY = 24 * 60 * 60 * 1000;
// About 26 real checkouts, each in a transaction: allow plenty of time.
const SLOW = 180_000;

describe("demo orders", () => {
  it(
    "creates a realistic history through the real order engine",
    async () => {
      await seedDemoData();
      const result = await seedDemoOrders();

      expect(result.skipped).toBe(false);
      expect(result.orders).toBeGreaterThanOrEqual(25);

      // Every kind of order is represented.
      const statuses = new Set((await SellerOrder.find()).map((part) => part.status));
      for (const status of ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED", "FAILED"]) {
        expect(statuses.has(status as never), status).toBe(true);
      }

      // The history reaches back weeks, and nothing is dated in the future.
      const oldest = (await Order.findOne().sort({ placedAt: 1 }))!;
      const newest = (await Order.findOne().sort({ placedAt: -1 }))!;
      expect(oldest.placedAt.getTime()).toBeLessThan(Date.now() - 30 * DAY);
      expect(newest.placedAt.getTime()).toBeLessThanOrEqual(Date.now());
      const latestChange = (await SellerOrder.find()).flatMap((part) => part.statusHistory.map((entry) => entry.at.getTime()));
      expect(Math.max(...latestChange)).toBeLessThanOrEqual(Date.now());

      // Money is consistent: delivered orders earned their commission.
      expect(await Commission.countDocuments({ status: "EARNED" })).toBeGreaterThanOrEqual(10);
      expect(await Payment.countDocuments({ status: "FAILED" })).toBe(1);

      const customer = (await User.findOne({ email: DEMO_CUSTOMER.email }))!;
      expect(await verifyDemoOrders(customer.id)).toEqual([]);
      expect(await ProductVariant.countDocuments({ stock: { $lt: 0 } })).toBe(0);
    },
    SLOW,
  );

  it(
    "can be run again without creating a second set",
    async () => {
      await seedDemoData();
      await seedDemoOrders();
      const before = await Order.countDocuments();

      const again = await seedDemoOrders();

      expect(again).toMatchObject({ skipped: true, orders: 0 });
      expect(await Order.countDocuments()).toBe(before);
    },
    SLOW,
  );

  it(
    "is removed by the reset, which also restarts the order numbers",
    async () => {
      await seedDemoData();
      await seedDemoOrders();
      expect(await Order.countDocuments()).toBeGreaterThan(0);

      const removed = await resetDemoData();

      expect(removed.orders).toBeGreaterThanOrEqual(25);
      expect(await Order.countDocuments()).toBe(0);
      expect(await SellerOrder.countDocuments()).toBe(0);
      expect(await Commission.countDocuments()).toBe(0);
      expect(await Payment.countDocuments()).toBe(0);
      expect(await Counter.countDocuments()).toBe(0);

      await seedDemoData();
      await seedDemoOrders();
      const first = (await Order.find()).map((order) => Number(order.orderNumber)).sort((a, b) => a - b)[0];
      expect(first).toBe(1001);
    },
    SLOW * 2,
  );

  it("reports a problem when the data is inconsistent", async () => {
    await seedDemoData();
    await seedDemoOrders();
    const customer = (await User.findOne({ email: DEMO_CUSTOMER.email }))!;

    const part = (await SellerOrder.findOne({ status: "DELIVERED" }))!;
    await Commission.updateOne({ sellerOrder: part._id }, { status: "PENDING" });

    const issues = await verifyDemoOrders(customer.id);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain(part.orderNumber);
  }, SLOW);
});