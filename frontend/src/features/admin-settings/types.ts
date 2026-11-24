export type AdminSettings = {
  /** Whole ETB, charged once per seller order. */
  deliveryFee: number;
  /** Percent of the items subtotal, between 0 and 50. */
  commissionRatePercent: number;
};