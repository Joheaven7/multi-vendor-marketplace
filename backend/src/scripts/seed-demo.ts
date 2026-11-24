import { connectDB, disconnectDB } from "../config/db";
import { env } from "../config/env";
import { User } from "../models/User";
import { logger } from "../utils/logger";
import { DEMO_CUSTOMER, DEMO_PASSWORD, DEMO_SELLERS } from "./demo-data";
import { seedDemoOrders, verifyDemoOrders } from "./demo-orders";
import { resetDemoData, seedDemoData } from "./demo-seed";

/**
 * npm run seed:demo                  add the demo data and about 26 sample orders (safe to repeat)
 * npm run seed:demo -- --reset       remove the demo accounts, products and orders first, then add them again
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
      const result = await seedDemoOrders();
      if (result.skipped) {
        logger.info("The demo customer already has orders: none were added (use --reset to start over)");
      } else {
        logger.info(result.byStatus, `Created ${result.orders} sample orders. Seller orders by status:`);
      }

      const customer = await User.findOne({ email: DEMO_CUSTOMER.email }).select("_id");
      if (customer) problems = await verifyDemoOrders(customer.id);
      if (problems.length === 0) logger.info("Self-check passed: totals, commissions and stock are consistent");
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
    logger.error("Self-check FAILED. The order engine produced inconsistent data:");
    for (const problem of problems) logger.error(`  - ${problem}`);
    process.exit(1);
  }
}

main().catch((err) => {
  logger.error({ err }, "Demo seed failed");
  process.exit(1);
});