import { connectDB, disconnectDB } from "../config/db";
import { env } from "../config/env";
import { User } from "../models/User";
import { logger } from "../utils/logger";
import { DEMO_CUSTOMER, DEMO_PASSWORD, DEMO_SELLERS } from "./demo-data";
import { backdateDemoNotifications, seedDemoReviews, verifyDemoEngagement } from "./demo-engagement";
import { seedDemoOrders, verifyDemoOrders } from "./demo-orders";
import { resetDemoData, seedDemoData } from "./demo-seed";

/**
 * npm run seed:demo                  add the demo data, about 26 sample orders, reviews and notifications
 * npm run seed:demo -- --reset       remove the demo accounts, products, orders and reviews first, then add them again
 * npm run seed:demo -- --no-orders   add the accounts and products only
 */
async function main() {
  if (env.NODE_ENV === "production") {
    logger.error("Refusing to seed demo data in production (it creates accounts with a known password).");
    process.exit(1);
  }

  let problems: string[] = [];

  await connectDB();
  try {
    if (process.argv.includes("--reset")) {
      logger.info(await resetDemoData(), "Removed existing demo data");
    }

    logger.info(await seedDemoData(), "Demo data ready (counts show what was newly created)");

    if (!process.argv.includes("--no-orders")) {
      const orders = await seedDemoOrders();
      if (orders.skipped) {
        logger.info("The demo customer already has orders: none were added (use --reset to start over)");
      } else {
        logger.info(orders.byStatus, `Created ${orders.orders} sample orders. Seller orders by status:`);
      }

      const reviews = await seedDemoReviews();
      if (reviews.skipped) logger.info("The demo customer already has reviews: none were added");
      else logger.info(`Created ${reviews.reviews} reviews, ${reviews.replies} with a seller reply`);

      const dated = await backdateDemoNotifications();
      logger.info(`Dated ${dated} notifications to match the orders (older ones are already read)`);

      const customer = await User.findOne({ email: DEMO_CUSTOMER.email }).select("_id");
      if (customer) problems = [...(await verifyDemoOrders(customer.id)), ...(await verifyDemoEngagement())];
      if (problems.length === 0) logger.info("Self-check passed: orders, commissions, stock and ratings are consistent");
    }

    console.log("\nDemo accounts (password for all: " + DEMO_PASSWORD + ")");
    console.log(`  customer  ${DEMO_CUSTOMER.email}`);
    for (const seller of DEMO_SELLERS) {
      const note = seller.status === "PENDING" ? "application waiting for approval" : "approved seller";
      console.log(`  seller    ${seller.owner.email}  (${seller.storeName}: ${note})`);
    }
    console.log("  admin     the account from ADMIN_EMAIL (run `npm run seed` first)\n");
  } finally {
    await disconnectDB();
  }

  if (problems.length > 0) {
    logger.error("Self-check FAILED. The data is inconsistent:");
    for (const problem of problems) logger.error(`  - ${problem}`);
    process.exit(1);
  }
}

main().catch((err) => {
  logger.error({ err }, "Demo seed failed");
  process.exit(1);
});