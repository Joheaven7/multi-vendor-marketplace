import type { OrderStatus } from "../../models/order-types";
import { SellerOrder } from "../../models/SellerOrder";
import { AppError } from "../../utils/AppError";
import {
  getCustomerOrder,
  getSellerOrder,
  type CustomerOrderDTO,
  type SellerOrderDetailDTO,
} from "./order-read.service";
import { transitionSellerOrder } from "./order.service";

/**
 * The seller moves their own seller order forward. The scope pins the order to this seller, so
 * another seller's order is "not found". The state machine decides whether the change is allowed.
 * Orders whose payment failed never count as orders, so they are "not found" too.
 */
export async function updateSellerOrderStatus(
  seller: { id: string; userId: string },
  sellerOrderId: string,
  input: { status: OrderStatus; note?: string },
): Promise<SellerOrderDetailDTO> {
  const exists = await SellerOrder.exists({ _id: sellerOrderId, seller: seller.id, status: { $ne: "FAILED" } });
  if (!exists) throw AppError.notFound("Order not found");

  await transitionSellerOrder({
    sellerOrderId,
    to: input.status,
    actor: "SELLER",
    actorUserId: seller.userId,
    scope: { sellerId: seller.id },
    note: input.note,
  });

  return getSellerOrder(seller.id, sellerOrderId);
}

/**
 * The customer cancels one seller's part of their order. Allowed only while it is PENDING or
 * CONFIRMED. Stock goes back and the commission is cancelled; refunds are not automated yet.
 * Returns the whole order again, so the screen can redraw every seller's part.
 */
export async function cancelSellerOrderAsCustomer(
  userId: string,
  sellerOrderId: string,
  reason?: string,
): Promise<CustomerOrderDTO> {
  const sellerOrder = await SellerOrder.findOne({
    _id: sellerOrderId,
    user: userId,
    status: { $ne: "FAILED" },
  }).select("order");
  if (!sellerOrder) throw AppError.notFound("Order not found");

  await transitionSellerOrder({
    sellerOrderId,
    to: "CANCELLED",
    actor: "CUSTOMER",
    actorUserId: userId,
    scope: { userId },
    note: reason,
  });

  return getCustomerOrder(userId, sellerOrder.order.toString());
}