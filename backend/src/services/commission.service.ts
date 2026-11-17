export type CommissionBreakdown = {
  /** The items subtotal the commission is calculated on, in whole ETB. */
  orderAmount: number;
  ratePercent: number;
  commissionAmount: number;
  sellerEarnings: number;
};

/**
 * The only place commission is calculated. Rounds half up to whole ETB, and the seller gets
 * the remainder, so the two parts always add up to the order amount exactly.
 *
 *   calculateCommission(10000, 10) -> { commissionAmount: 1000, sellerEarnings: 9000 }
 */
export function calculateCommission(orderAmount: number, ratePercent: number): CommissionBreakdown {
  if (!Number.isInteger(orderAmount) || orderAmount < 0) {
    throw new RangeError("The order amount must be a whole number of ETB, 0 or more");
  }
  if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 50) {
    throw new RangeError("The commission rate must be between 0 and 50 percent");
  }

  // Work in hundredths of a percent (12.5% = 1250) to avoid floating-point surprises.
  const basisPoints = Math.round(ratePercent * 100);
  const commissionAmount = Math.round((orderAmount * basisPoints) / 10_000);

  return {
    orderAmount,
    ratePercent,
    commissionAmount,
    sellerEarnings: orderAmount - commissionAmount,
  };
}