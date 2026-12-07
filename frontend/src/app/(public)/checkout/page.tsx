import type { Metadata } from "next";
import { CheckoutView } from "@/features/checkout/components/checkout-view";

export const metadata: Metadata = {
  title: "Checkout",
  description: "Choose a delivery address and payment method to place your order.",
};

export default function CheckoutPage() {
  return <CheckoutView />;
}