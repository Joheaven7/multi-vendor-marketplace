import type { Address } from "@/features/addresses/types";
import type { CartData } from "@/features/cart/types";

export type PaymentMethod = "MOCK_CARD" | "CASH_ON_DELIVERY";
export type PaymentStatus = "PENDING" | "PROCESSING" | "SUCCESSFUL" | "FAILED";
export type Simulation = "success" | "failed" | "pending";

export type Payment = {
  id: string;
  reference: string;
  status: PaymentStatus;
  method: PaymentMethod;
  amount: number;
  currency: "ETB";
  failureReason?: string;
  createdAt: string;
};

/** The order that checkout placed. Null when the payment failed (no order is kept). */
export type OrderSummary = {
  id: string;
  /** e.g. "1001" */
  orderNumber: string;
  status: string;
  total: number;
  sellerOrders: {
    id: string;
    /** e.g. "1001-A" */
    orderNumber: string;
    storeName: string;
    status: string;
    total: number;
  }[];
};

export type PaymentMethodOption = { id: PaymentMethod; label: string; description: string };

export type Quote = {
  cart: CartData;
  addresses: Address[];
  address: Address | null;
  canPay: boolean;
  total: number;
  paymentMethods: PaymentMethodOption[];
  /** Whether this server lets the page choose what a mock payment does. */
  allowSimulation: boolean;
};

export type PayInput = {
  addressId: string;
  method: PaymentMethod;
  expectedTotal: number;
  simulate?: Simulation;
};

export type PayResult = {
  payment: Payment;
  order: OrderSummary | null;
  replayed: boolean;
};