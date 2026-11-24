import { Types, type HydratedDocument } from "mongoose";
import { Commission } from "../../models/Commission";
import { Order } from "../../models/Order";
import { OrderItem, type IOrderItem } from "../../models/OrderItem";
import type { OrderActor, OrderStatus } from "../../models/order-types";
import { Payment, type PaymentMethod, type PaymentStatus } from "../../models/Payment";
import { Seller } from "../../models/Seller";
import { SellerOrder, type ISellerOrder, type IStatusChange } from "../../models/SellerOrder";
import {
  VISIBLE_ORDER_STATUSES,
  type CustomerOrderListQuery,
  type SellerOrderListQuery,
  type VisibleOrderStatus,
} from "../../validators/order.validator";
import { AppError } from "../../utils/AppError";
import { buildPaginationMeta, escapeRegex, getSkip } from "../../utils/pagination";
import { ORDER_TRANSITIONS, canActorTransition } from "./order-state-machine";

/**
 * Every query here starts from an id that comes from the signed-in user's session
 * (a user id for customers, a seller id for sellers). Anything outside that scope is
 * simply "not found". Orders whose payment failed are never shown.
 */

/* -------------------------------------------------------------------------- */
/*  Shared shapes                                                              */
/* -------------------------------------------------------------------------- */

export type TimelineEntryDTO = {
  status: OrderStatus;
  at: Date;
  /** Who made the change: the system, the customer, the seller or an admin. Never a user id. */
  actor: OrderActor;
  note?: string;
};

export type OrderItemDTO = {
  id: string;
  productName: string;
  productSlug: string;
  image: string | null;
  optionSummary: string;
  unitPrice: number;
  discountPercent: number;
  unitFinalPrice: number;
  quantity: number;
  lineTotal: number;
  /** Only in the seller's view. */
  sku?: string;
};

const toTimeline = (history: IStatusChange[]): TimelineEntryDTO[] =>
  history.map((entry) => ({ status: entry.status, at: entry.at, actor: entry.actor, note: entry.note }));

function toItemDTO(item: HydratedDocument<IOrderItem>, withSku: boolean): OrderItemDTO {
  return {
    id: item.id,
    productName: item.productName,
    productSlug: item.productSlug,
    image: item.image ?? null,
    optionSummary: item.optionSummary,
    unitPrice: item.unitPrice,
    discountPercent: item.discountPercent,
    unitFinalPrice: item.unitFinalPrice,
    quantity: item.quantity,
    lineTotal: item.lineTotal,
    ...(withSku ? { sku: item.sku } : {}),
  };
}

/** What a seller receives for their part: items minus commission, plus the delivery fee they keep. */
function earningsOf(
  sellerOrder: Pick<ISellerOrder, "status" | "subtotal" | "commissionAmount" | "deliveryFee">,
): number {
  if (sellerOrder.status === "CANCELLED" || sellerOrder.status === "FAILED") return 0;
  return sellerOrder.subtotal - sellerOrder.commissionAmount + sellerOrder.deliveryFee;
}

/** The changes a seller may make next, straight from the state machine. */
function nextActionsFor(status: OrderStatus): OrderStatus[] {
  return ORDER_TRANSITIONS[status].filter((to) => canActorTransition("SELLER", status, to));
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) map.set(key(row), [...(map.get(key(row)) ?? []), row]);
  return map;
}

/* -------------------------------------------------------------------------- */
/*  Customer                                                                   */
/* -------------------------------------------------------------------------- */

export type CustomerOrderListItemDTO = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  placedAt: Date;
  total: number;
  itemCount: number;
  sellerOrders: { id: string; orderNumber: string; storeName: string; status: OrderStatus }[];
};

export async function listCustomerOrders(userId: string, query: CustomerOrderListQuery) {
  const { page, limit } = query;
  const filter: Record<string, unknown> = { user: userId, status: { $ne: "FAILED" } };

  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ placedAt: -1, _id: -1 }).skip(getSkip(page, limit)).limit(limit),
    Order.countDocuments(filter),
  ]);
  const orderIds = orders.map((order) => order._id);

  const [sellerOrders, itemCounts] = await Promise.all([
    SellerOrder.find({ order: { $in: orderIds } }).sort({ _id: 1 }),
    OrderItem.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { order: { $in: orderIds } } },
      { $group: { _id: "$order", count: { $sum: "$quantity" } } },
    ]),
  ]);
  const sellers = await Seller.find({
    _id: { $in: [...new Set(sellerOrders.map((so) => so.seller.toString()))] },
  }).select("storeName");

  const storeNames = new Map(sellers.map((seller) => [seller.id, seller.storeName]));
  const countByOrder = new Map(itemCounts.map((row) => [row._id.toString(), row.count]));
  const sellerOrdersByOrder = groupBy(sellerOrders, (so) => so.order.toString());

  const items: CustomerOrderListItemDTO[] = orders.map((order) => ({
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    placedAt: order.placedAt,
    total: order.total,
    itemCount: countByOrder.get(order.id) ?? 0,
    sellerOrders: (sellerOrdersByOrder.get(order.id) ?? []).map((so) => ({
      id: so.id,
      orderNumber: so.orderNumber,
      storeName: storeNames.get(so.seller.toString()) ?? "Seller",
      status: so.status,
    })),
  }));

  return { items, pagination: buildPaginationMeta(page, limit, total) };
}

export type CustomerSellerOrderDTO = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  store: { name: string; slug: string };
  items: OrderItemDTO[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  timeline: TimelineEntryDTO[];
  cancellationReason?: string;
  /** Whether the customer may still cancel this seller's part. */
  canCancel: boolean;
};

export type CustomerOrderDTO = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  placedAt: Date;
  subtotal: number;
  deliveryTotal: number;
  total: number;
  shippingAddress: {
    fullName: string;
    phone: string;
    region: string;
    city: string;
    subcity?: string;
    details?: string;
  };
  payment: { reference: string; status: PaymentStatus; method: PaymentMethod } | null;
  sellerOrders: CustomerSellerOrderDTO[];
};

export async function getCustomerOrder(userId: string, orderId: string): Promise<CustomerOrderDTO> {
  const order = await Order.findOne({ _id: orderId, user: userId, status: { $ne: "FAILED" } });
  if (!order) throw AppError.notFound("Order not found");

  const [sellerOrders, items, payment] = await Promise.all([
    SellerOrder.find({ order: order._id }).sort({ _id: 1 }),
    OrderItem.find({ order: order._id }).sort({ _id: 1 }),
    Payment.findById(order.payment).select("reference status method"),
  ]);
  const sellers = await Seller.find({ _id: { $in: sellerOrders.map((so) => so.seller) } }).select("storeName slug");
  const sellerById = new Map(sellers.map((seller) => [seller.id, seller]));
  const itemsBySellerOrder = groupBy(items, (item) => item.sellerOrder.toString());

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    placedAt: order.placedAt,
    subtotal: order.subtotal,
    deliveryTotal: order.deliveryTotal,
    total: order.total,
    shippingAddress: {
      fullName: order.shippingAddress.fullName,
      phone: order.shippingAddress.phone,
      region: order.shippingAddress.region,
      city: order.shippingAddress.city,
      subcity: order.shippingAddress.subcity,
      details: order.shippingAddress.details,
    },
    payment: payment ? { reference: payment.reference, status: payment.status, method: payment.method } : null,
    sellerOrders: sellerOrders.map((so) => {
      const seller = sellerById.get(so.seller.toString());
      return {
        id: so.id,
        orderNumber: so.orderNumber,
        status: so.status,
        store: { name: seller?.storeName ?? "Seller", slug: seller?.slug ?? "" },
        items: (itemsBySellerOrder.get(so.id) ?? []).map((item) => toItemDTO(item, false)),
        subtotal: so.subtotal,
        deliveryFee: so.deliveryFee,
        total: so.total,
        timeline: toTimeline(so.statusHistory),
        cancellationReason: so.cancellationReason,
        canCancel: canActorTransition("CUSTOMER", so.status, "CANCELLED"),
      };
    }),
  };
}

/* -------------------------------------------------------------------------- */
/*  Seller                                                                     */
/* -------------------------------------------------------------------------- */

export type SellerOrderCounts = Record<"ALL" | VisibleOrderStatus, number>;

export type SellerOrderListItemDTO = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  placedAt: Date;
  recipientName: string;
  city: string;
  itemCount: number;
  total: number;
  youEarn: number;
  /** The changes the seller may make next. Empty once the order is finished. */
  nextActions: OrderStatus[];
};

async function countSellerOrders(sellerId: string): Promise<SellerOrderCounts> {
  const rows = await SellerOrder.aggregate<{ _id: OrderStatus; count: number }>([
    { $match: { seller: new Types.ObjectId(sellerId), status: { $ne: "FAILED" } } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);

  const counts: SellerOrderCounts = {
    ALL: 0,
    PENDING: 0,
    CONFIRMED: 0,
    PROCESSING: 0,
    SHIPPED: 0,
    DELIVERED: 0,
    CANCELLED: 0,
  };
  for (const row of rows) {
    if (VISIBLE_ORDER_STATUSES.includes(row._id as VisibleOrderStatus)) {
      counts[row._id as VisibleOrderStatus] = row.count;
      counts.ALL += row.count;
    }
  }
  return counts;
}

export async function listSellerOrders(sellerId: string, query: SellerOrderListQuery) {
  const { page, limit, status, search } = query;

  const filter: Record<string, unknown> = { seller: sellerId, status: { $ne: "FAILED" } };
  if (status) filter.status = status;
  if (search) filter.orderNumber = new RegExp(escapeRegex(search), "i");

  // Orders that are waiting for the seller show the longest-waiting one first.
  const oldestFirst = status === "PENDING" || status === "CONFIRMED";
  const sort = oldestFirst ? { createdAt: 1 as const, _id: 1 as const } : { createdAt: -1 as const, _id: -1 as const };

  const [sellerOrders, total, counts] = await Promise.all([
    SellerOrder.find(filter).sort(sort).skip(getSkip(page, limit)).limit(limit),
    SellerOrder.countDocuments(filter),
    countSellerOrders(sellerId),
  ]);

  const [orders, itemCounts] = await Promise.all([
    Order.find({ _id: { $in: sellerOrders.map((so) => so.order) } }).select("shippingAddress"),
    OrderItem.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { sellerOrder: { $in: sellerOrders.map((so) => so._id) } } },
      { $group: { _id: "$sellerOrder", count: { $sum: "$quantity" } } },
    ]),
  ]);
  const addressByOrder = new Map(orders.map((order) => [order.id, order.shippingAddress]));
  const countBySellerOrder = new Map(itemCounts.map((row) => [row._id.toString(), row.count]));

  const items: SellerOrderListItemDTO[] = sellerOrders.map((so) => {
    const address = addressByOrder.get(so.order.toString());
    return {
      id: so.id,
      orderNumber: so.orderNumber,
      status: so.status,
      placedAt: so.createdAt,
      recipientName: address?.fullName ?? "",
      city: address?.city ?? "",
      itemCount: countBySellerOrder.get(so.id) ?? 0,
      total: so.total,
      youEarn: earningsOf(so),
      nextActions: nextActionsFor(so.status),
    };
  });

  return { items, pagination: buildPaginationMeta(page, limit, total), counts };
}

export type SellerOrderDetailDTO = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  placedAt: Date;
  items: OrderItemDTO[];
  /** Where to deliver. Copied from the order, so later address edits never change it. */
  recipient: {
    fullName: string;
    phone: string;
    region: string;
    city: string;
    subcity?: string;
    details?: string;
  };
  payment: {
    method: PaymentMethod;
    /** For cash on delivery: the amount the seller collects for this part. Otherwise 0. */
    cashToCollect: number;
  };
  amounts: {
    subtotal: number;
    deliveryFee: number;
    total: number;
    commissionRatePercent: number;
    commissionAmount: number;
    commissionStatus: string | null;
    youEarn: number;
  };
  timeline: TimelineEntryDTO[];
  cancellationReason?: string;
  nextActions: OrderStatus[];
};

export async function getSellerOrder(sellerId: string, sellerOrderId: string): Promise<SellerOrderDetailDTO> {
  const sellerOrder = await SellerOrder.findOne({
    _id: sellerOrderId,
    seller: sellerId,
    status: { $ne: "FAILED" },
  });
  if (!sellerOrder) throw AppError.notFound("Order not found");

  const [order, items, commission] = await Promise.all([
    Order.findById(sellerOrder.order),
    OrderItem.find({ sellerOrder: sellerOrder._id }).sort({ _id: 1 }),
    Commission.findOne({ sellerOrder: sellerOrder._id }),
  ]);
  if (!order) throw AppError.notFound("Order not found");

  const payment = await Payment.findById(order.payment).select("method");
  const collectsCash = payment?.method === "CASH_ON_DELIVERY" && sellerOrder.status !== "CANCELLED";

  return {
    id: sellerOrder.id,
    orderNumber: sellerOrder.orderNumber,
    status: sellerOrder.status,
    placedAt: sellerOrder.createdAt,
    items: items.map((item) => toItemDTO(item, true)),
    recipient: {
      fullName: order.shippingAddress.fullName,
      phone: order.shippingAddress.phone,
      region: order.shippingAddress.region,
      city: order.shippingAddress.city,
      subcity: order.shippingAddress.subcity,
      details: order.shippingAddress.details,
    },
    payment: {
      method: payment?.method ?? "MOCK_CARD",
      cashToCollect: collectsCash ? sellerOrder.total : 0,
    },
    amounts: {
      subtotal: sellerOrder.subtotal,
      deliveryFee: sellerOrder.deliveryFee,
      total: sellerOrder.total,
      commissionRatePercent: sellerOrder.commissionRatePercent,
      commissionAmount: sellerOrder.commissionAmount,
      commissionStatus: commission?.status ?? null,
      youEarn: earningsOf(sellerOrder),
    },
    timeline: toTimeline(sellerOrder.statusHistory),
    cancellationReason: sellerOrder.cancellationReason,
    nextActions: nextActionsFor(sellerOrder.status),
  };
}