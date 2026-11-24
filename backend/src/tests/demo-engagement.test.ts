import { describe, expect, it } from "vitest";
import { Notification } from "../models/Notification";
import { Product } from "../models/Product";
import { Review } from "../models/Review";
import { User } from "../models/User";
import { Wishlist } from "../models/Wishlist";
import { DEMO_CUSTOMER } from "../scripts/demo-data";
import { backdateDemoNotifications, seedDemoReviews, verifyDemoEngagement } from "../scripts/demo-engagement";
import { seedDemoOrders } from "../scripts/demo-orders";
import { resetDemoData, seedDemoData } from "../scripts/demo-seed";

const DAY = 24 * 60 * 60 * 1000;
// About 26 real checkouts and a dozen reviews, each in a transaction: allow plenty of time.
const SLOW = 240_000;

async function seedEverything() {
  await seedDemoData();
  await seedDemoOrders();
  const reviews = await seedDemoReviews();
  await backdateDemoNotifications();
  return reviews;
}

describe("demo engagement", () => {
  it(
    "creates real reviews with consistent ratings, and dated notifications",
    async () => {
      const result = await seedEverything();

      expect(result.reviews).toBeGreaterThanOrEqual(8);
      expect(result.replies).toBeGreaterThanOrEqual(3);
      expect(await Review.countDocuments()).toBe(result.reviews);
      expect(await verifyDemoEngagement()).toEqual([]);

      // Products with a review now show a genuine rating.
      const rated = await Product.find({ ratingCount: { $gt: 0 } });
      expect(rated).toHaveLength(result.reviews);
      expect(rated.every((product) => product.ratingAverage >= 1 && product.ratingAverage <= 5)).toBe(true);

      // No review is dated in the future, and each reply comes after its review.
      const reviews = await Review.find();
      expect(reviews.every((review) => review.createdAt.getTime() <= Date.now())).toBe(true);
      expect(reviews.filter((review) => review.reply).every((review) => review.reply!.repliedAt >= review.createdAt)).toBe(true);

      // The customer's inbox reaches back weeks, with the old ones read and the recent ones unread.
      const customer = (await User.findOne({ email: DEMO_CUSTOMER.email }))!;
      const mine = await Notification.find({ user: customer._id }).sort({ createdAt: 1 });
      expect(mine.length).toBeGreaterThanOrEqual(20);
      expect(mine[0].createdAt.getTime()).toBeLessThan(Date.now() - 30 * DAY);
      expect(mine[0].readAt).toBeDefined();
      expect(mine.some((notification) => !notification.readAt)).toBe(true);
      expect(mine.every((notification) => notification.createdAt.getTime() <= Date.now())).toBe(true);
    },
    SLOW,
  );

  it(
    "can be run again without adding a second set",
    async () => {
      await seedEverything();
      const before = await Review.countDocuments();

      const again = await seedDemoReviews();

      expect(again).toMatchObject({ skipped: true, reviews: 0 });
      expect(await Review.countDocuments()).toBe(before);
    },
    SLOW,
  );

  it(
    "is removed by the reset: reviews, notifications and wishlists",
    async () => {
      await seedEverything();
      const customer = (await User.findOne({ email: DEMO_CUSTOMER.email }))!;
      await Wishlist.create({ user: customer._id, items: [] });

      await resetDemoData();

      expect(await Review.countDocuments()).toBe(0);
      expect(await Notification.countDocuments()).toBe(0);
      expect(await Wishlist.countDocuments()).toBe(0);
    },
    SLOW * 2,
  );

  it("reports a rating that does not match the reviews", async () => {
    await seedEverything();
    const product = (await Product.findOne({ ratingCount: { $gt: 0 } }))!;
    await Product.updateOne({ _id: product._id }, { ratingCount: product.ratingCount + 5 });

    const issues = await verifyDemoEngagement();
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain(product.name);
  }, SLOW);
});