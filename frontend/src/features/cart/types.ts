export type CartIssueCode = "UNAVAILABLE" | "OUT_OF_STOCK" | "INSUFFICIENT_STOCK" | "PRICE_CHANGED";

export type CartIssue = {
  code: CartIssueCode;
  message: string;
  availableQuantity?: number;
  previousPrice?: number;
};

export type CartLine = {
  variantId: string;
  productId: string | null;
  productSlug: string | null;
  productName: string;
  image: string | null;
  /** e.g. "Black / M". Empty for products without options. */
  optionSummary: string;
  unitPrice: number;
  unitFinalPrice: number;
  discountPercent: number;
  quantity: number;
  /** The most the customer can ask for right now. 0 when unavailable. */
  maxQuantity: number;
  lineTotal: number;
  /** False when the line cannot be bought as it is. Such lines are left out of the totals. */
  purchasable: boolean;
  issues: CartIssue[];
};

export type CartGroup = {
  seller: { id: string; storeName: string; slug: string };
  lines: CartLine[];
  subtotal: number;
  deliveryFee: number;
  total: number;
};

export type CartData = {
  groups: CartGroup[];
  itemCount: number;
  subtotal: number;
  deliveryTotal: number;
  total: number;
  deliveryFeePerSeller: number;
  canCheckout: boolean;
  hasIssues: boolean;
};