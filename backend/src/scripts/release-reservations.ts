import { connectDB, disconnectDB } from "../config/db";
import { releaseStaleReservations } from "../services/orders/order.service";
import { logger } from "../utils/logger";

/**
 * Frees stock held by checkouts that never completed (`npm run orders:release`).
 * Pass a custom cutoff in minutes as the first CLI argument if needed (defaults to 30).
 */
async function main() {
  const arg = process.argv[2];
  const parsed = arg !== undefined ? Number(arg) : undefined;
  const olderThanMinutes = parsed !== undefined && Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;

  await connectDB();
  try {
    const released = await releaseStaleReservations(olderThanMinutes);
    logger.info({ released }, "Released stale payment reservations");
  } finally {
    await disconnectDB();
  }
}

main().catch((err) => {
  logger.error({ err }, "Release reservations failed");
  process.exit(1);
});
