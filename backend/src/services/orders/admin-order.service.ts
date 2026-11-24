import { Commission } from "../../models/Commission";
import { Order } from "../../models/Order";
import { OrderItem } from "../../models/OrderItem";
import { ORDER_STATUSES, type OrderActor, type OrderStatus } from "../../models/order-types";
import { Payment, type PaymentMethod, type PaymentStatus } from "../../models/Payment";
import { Seller } from "../../models/Seller";
import { SellerOrder } from "../../models/SellerOrder";
import { User } from "../../models/User";
import { AppError } from "../../utils/AppError";
import { buildPaginationMeta, escapeRegex, getSkip } from "../../utils/pagination";
import {
  ADMIN_TARGET_STATUSES,
  type AdminOrderListQuery,
  type AdminStatusInput,
} from "../../validators/admin-order.validator";
import { transitionSellerOrder } from "./order.service";
import { ORDER_TRANSITIONS } from "./order-state-machine";

/** Admins see everything, failed payments included. Only admin routes call this file. */

const ADMIN_TARGETS = new Set<string>(ADMIN_TARGET_STATUSES);

/** The steps an admin may take next: the valid ones, minus the ones that belong to payments. */
const nextActionsForAdmin = (status: OrderStatus): OrderStatus[] =>
  ORDER_TRANSITIONS[status].filter((to) => ADMIN_TARGETS.has(to));

/* -------------------------------------------------------------------------- */
/*  List                                                                       */
/* -------------------------------------------------------------------------- */

export type AdminOrderCounts = Record<"ALL" | OrderStatus, number>;

export type AdminOrderListItemDTO = {
  id: string;
  /** The parent order the admin opens. */
  orderId: string;
  orderNumber: string;
  parentOrderNumber: string;
  status: OrderStatus;
  placedAt: Date;
  seller: { id: string; storeName: string };
  customerName: string;
  city: string;
  total: number;
  commissionAmount: number;
  payment: { method: PaymentMethod; status: PaymentStatus } | null;
};

export async function listAdminOrders(query: AdminOrderListQuery) {
  const { page, limit, status, sellerId, search } = query;

  const filter: Record<string, unknown> = {};
  if (status) filter.status = status;
  if (sellerId) filter.seller = sellerId;
  if (search) filter.orderNumber = new RegExp(escapeRegex(search), "i");

  const [sellerOrders, total, statusRows] = await Promise.all([
    SellerOrder.find(filter).sort({ createdAt: -1, _id: -1 }).skip(getSkip(page, limit)).limit(limit),
    SellerOrder.countDocuments(filter),
    SellerOrder.aggregate<{ _id: OrderStatus; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
  ]);

  const orders = await Order.find({ _id: { $in: sellerOrders.map((so) => so.order) } }).select(
    "orderNumber payment shippingAddress",
  );
  const [payments, sellers] = await Promise.all([
    Payment.find({ _id: { $in: orders.map((order) => order.payment) } }).select("method status"),
    Seller.find({ _id: { $in: sellerOrders.map((so) => so.seller) } }).select("storeName"),
  ]);
  const orderById = new Map(orders.map((order) => [order.id, order]));
  const paymentById = new Map(payments.map((payment) => [payment.id, payment]));
  const storeNameById = new Map(sellers.map((seller) => [seller.id, seller.storeName]));

  const counts = Object.fromEntries(["ALL", ...ORDER_STATUSES].map((key) => [key, 0])) as AdminOrderCounts;
  for (const row of statusRows) {
    counts[row._id] = row.count;
    counts.ALL += row.count;
  }

  const items: AdminOrderListItemDTO[] = sellerOrders.map((so) => {
    const order = orderById.get(so.order.toString());
    const payment = order ? paymentById.get(order.payment.toString()) : undefined;
    return {
      id: so.id,
      orderId: so.order.toString(),
      orderNumber: so.orderNumber,
      parentOrderNumber: order?.orderNumber ?? "",
      status: so.status,
      placedAt: so.createdAt,
      seller: { id: so.seller.toString(), storeName: storeNameById.get(so.seller.toString()) ?? "Seller" },
      customerName: order?.shippingAddress.fullName ?? "",
      city: order?.shippingAddress.city ?? "",
      total: so.total,
      commissionAmount: so.commissionAmount,
      payment: payment ? { method: payment.method, status: payment.status } : null,
    };
  });

  return { items, pagination: buildPaginationMeta(page, limit, total), counts };
}

/* -------------------------------------------------------------------------- */
/*  Detail                                                                     */
/* -------------------------------------------------------------------------- */

export type AdminOrderDetailDTO = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  placedAt: Date;
  subtotal: number;
  deliveryTotal: number;
  total: number;
  customer: { id: string; name: string; email: string } | null;
  shippingAddress: {
    fullName: string;
    phone: string;
    region: string;
    city: string;
    subcity?: string;
    details?: string;
  };
  payment: {
    reference: string;
    status: PaymentStatus;
    method: PaymentMethod;
    amount: number;
    failureReason?: string;
  } | null;
  sellerOrders: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
    seller: { id: string; storeName: string; slug: string };
    items: {
      id: string;
      productName: string;
      optionSummary: string;
      sku: string;
      unitFinalPrice: number;
      quantity: number;
      lineTotal: number;
    }[];
    subtotal: number;
    deliveryFee: number;
    total: number;
    commission: { ratePercent: number; amount: number; status: string | null };
    timeline: {
      status: OrderStatus;
      at: Date;
      actor: OrderActor;
      /** The name of the person who made the change (not set for the system). */
      byName?: string;
      note?: string;
    }[];
    cancellationReason?: string;
    /** The steps an admin may take next. */
    nextActions: OrderStatus[];
  }[];
};

export async function getAdminOrder(orderId: string): Promise<AdminOrderDetailDTO> {
  const order = await Order.findById(orderId);
  if (!order) throw AppError.notFound("Order not found");

  const [sellerOrders, items, commissions, payment, customer] = await Promise.all([
    SellerOrder.find({ order: order._id }).sort({ _id: 1 }),
    OrderItem.find({ order: order._id }).sort({ _id: 1 }),
    Commission.find({ order: order._id }),
    Payment.findById(order.payment),
    User.findById(order.user).select("name email"),
  ]);

  const sellers = await Seller.find({ _id: { $in: sellerOrders.map((so) => so.seller) } }).select("storeName slug");
  const sellerById = new Map(sellers.map((seller) => [seller.id, seller]));

  const actorIds = new Set<string>();
  for (const so of sellerOrders) for (const change of so.statusHistory) if (change.by) actorIds.add(change.by.toString());
  const actors = await User.find({ _id: { $in: [...actorIds] } }).select("name");
  const actorName = new Map(actors.map((actor) => [actor.id, actor.name]));

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    placedAt: order.placedAt,
    subtotal: order.subtotal,
    deliveryTotal: order.deliveryTotal,
    total: order.total,
    customer: customer ? { id: customer.id, name: customer.name, email: customer.email } : null,
    shippingAddress: {
      fullName: order.shippingAddress.fullName,
      phone: order.shippingAddress.phone,
      region: order.shippingAddress.region,
      city: order.shippingAddress.city,
      subcity: order.shippingAddress.subcity,
      details: order.shippingAddress.details,
    },
    payment: payment
      ? {
          reference: payment.reference,
          status: payment.status,
          method: payment.method,
          amount: payment.amount,
          failureReason: payment.failureReason,
        }
      : null,
    sellerOrders: sellerOrders.map((so) => {
      const seller = sellerById.get(so.seller.toString());
      const commission = commissions.find((record) => record.sellerOrder.equals(so._id));
      return {
        id: so.id,
        orderNumber: so.orderNumber,
        status: so.status,
        seller: { id: so.seller.toString(), storeName: seller?.storeName ?? "Seller", slug: seller?.slug ?? "" },
        items: items
          .filter((item) => item.sellerOrder.equals(so._id))
          .map((item) => ({
            id: item.id,
            productName: item.productName,
            optionSummary: item.optionSummary,
            sku: item.sku,
            unitFinalPrice: item.unitFinalPrice,
            quantity: item.quantity,
            lineTotal: item.lineTotal,
          })),
        subtotal: so.subtotal,
        deliveryFee: so.deliveryFee,
        total: so.total,
        commission: {
          ratePercent: so.commissionRatePercent,
          amount: so.commissionAmount,
          status: commission?.status ?? null,
        },
        timeline: so.statusHistory.map((change) => ({
          status: change.status,
          at: change.at,
          actor: change.actor,
          byName: change.by ? actorName.get(change.by.toString()) : undefined,
          note: change.note,
        })),
        cancellationReason: so.cancellationReason,
        nextActions: nextActionsForAdmin(so.status),
      };
    }),
  };
}

/* -------------------------------------------------------------------------- */
/*  Intervention                                                               */
/* -------------------------------------------------------------------------- */

/**
 * An admin moves one seller order. It goes through the same state machine as everybody else
 * (impossible steps are refused), the history records the admin, and cancelling gives the stock back.
 * Returns the whole order again, so the screen can redraw every part.
 */
export async function updateAdminSellerOrderStatus(
  adminUserId: string,
  sellerOrderId: string,
  input: AdminStatusInput,
): Promise<AdminOrderDetailDTO> {
  const sellerOrder = await SellerOrder.findById(sellerOrderId).select("order");
  if (!sellerOrder) throw AppError.notFound("Order not found");

  await transitionSellerOrder({
    sellerOrderId,
    to: input.status,
    actor: "ADMIN",
    actorUserId: adminUserId,
    note: input.note || undefined,
  });

  return getAdminOrder(sellerOrder.order.toString());
}