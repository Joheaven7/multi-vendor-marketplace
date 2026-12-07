import type { Metadata } from "next";
import { CartView } from "@/features/cart/components/cart-view";

export const metadata: Metadata = {
  title: "Your cart",
  description: "Review the items in your shopping cart before checking out.",
};

export default function CartPage() {
  return <CartView />;
}