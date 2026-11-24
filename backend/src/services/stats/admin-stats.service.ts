import { Types } from "mongoose";
import { Commission } from "../../models/Commission";
import { ORDER_STATUSES, type OrderStatus } from "../../models/order-types";
import { Payment } from "../../models/Payment";
import { Product } from "../../models/Product";
import { Seller } from "../../models/Seller";
import { SellerOrder } from "../../models/SellerOrder";
import { User } from "../../models/User";
import { ADDIS_TIMEZONE, lastDays } from "../../utils/dates";
import type { DashboardQuery } from "../../validators/stats.validator";

/**
 * Definitions (they are also written on the screen):
 *  - Sales: the item subtotals of seller orders that are not cancelled or failed.
 *  - Platform revenue: the commission amounts of delivered orders ("earned"), and of orders that
 *    are still open ("expected").
 */

const OPEN_STATUSES: OrderStatus[] = ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED"];
const NOT_COUNTED: OrderStatus[] = ["CANCELLED", "FAILED"];

type Money = { amount: number; count: number };

export async function getAdminDashboard(query: DashboardQuery, now: Date = new Date()) {
  const { from, keys } = lastDays(query.days, now);
  const inPeriod = { createdAt: { $gte: from, $lte: now }, status: { $nin: NOT_COUNTED } };
  const sumCommission = { $sum: "$commissionAmount" };

  const [
    statusRows,
    salesRows,
    dayRows,
    earnedInPeriodRows,
    earnedTotalRows,
    expectedRows,
    topRows,
    totalCustomers,
    newCustomers,
    activeSellers,
    newSellers,
    sellersAwaitingApproval,
    productsAwaitingReview,
    failedPayments,
  ] = await Promise.all([
    SellerOrder.aggregate<{ _id: OrderStatus; count: number }>([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    SellerOrder.aggregate<{ orders: number; amount: number }>([
      { $match: inPeriod },
      { $group: { _id: null, orders: { $sum: 1 }, amount: { $sum: "$subtotal" } } },
    ]),
    SellerOrder.aggregate<{ _id: string; orders: number; amount: number }>([
      { $match: inPeriod },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: ADDIS_TIMEZONE } },
          orders: { $sum: 1 },
          amount: { $sum: "$subtotal" },
        },
      },
    ]),
    Commission.aggregate<Money & { _id: null }>([
      { $match: { status: "EARNED", earnedAt: { $gte: from, $lte: now } } },
      { $group: { _id: null, amount: sumCommission, count: { $sum: 1 } } },
    ]),
    Commission.aggregate<Money & { _id: null }>([
      { $match: { status: "EARNED" } },
      { $group: { _id: null, amount: sumCommission, count: { $sum: 1 } } },
    ]),
    Commission.aggregate<Money & { _id: null }>([
      { $match: { status: "PENDING" } },
      { $group: { _id: null, amount: sumCommission, count: { $sum: 1 } } },
    ]),
    SellerOrder.aggregate<{ _id: Types.ObjectId; orders: number; amount: number; commission: number }>([
      { $match: inPeriod },
      {
        $group: {
          _id: "$seller",
          orders: { $sum: 1 },
          amount: { $sum: "$subtotal" },
          commission: sumCommission,
        },
      },
      { $sort: { amount: -1, _id: 1 } },
      { $limit: 5 },
    ]),
    User.countDocuments({ role: "CUSTOMER" }),
    User.countDocuments({ role: "CUSTOMER", createdAt: { $gte: from, $lte: now } }),
    Seller.countDocuments({ status: "ACTIVE" }),
    Seller.countDocuments({ createdAt: { $gte: from, $lte: now } }),
    Seller.countDocuments({ status: "PENDING" }),
    Product.countDocuments({ status: "PENDING_REVIEW", deletedAt: null }),
    Payment.countDocuments({ status: "FAILED", createdAt: { $gte: from, $lte: now } }),
  ]);

  const sellers = await Seller.find({ _id: { $in: topRows.map((row) => row._id) } }).select("storeName slug");
  const sellerById = new Map(sellers.map((seller) => [seller.id, seller]));

  const ordersByStatus = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0])) as Record<OrderStatus, number>;
  for (const row of statusRows) ordersByStatus[row._id] = row.count;

  const byDay = new Map(dayRows.map((row) => [row._id, row]));

  return {
    period: { days: query.days, from, to: now },
    revenue: {
      earnedInPeriod: earnedInPeriodRows[0]?.amount ?? 0,
      earnedTotal: earnedTotalRows[0]?.amount ?? 0,
      expected: expectedRows[0]?.amount ?? 0,
    },
    sales: { orders: salesRows[0]?.orders ?? 0, amount: salesRows[0]?.amount ?? 0 },
    orders: {
      /** Not yet delivered or cancelled. */
      open: OPEN_STATUSES.reduce((sum, status) => sum + ordersByStatus[status], 0),
      byStatus: ordersByStatus,
    },
    people: { totalCustomers, newCustomers, activeSellers, newSellers },
    queues: { sellersAwaitingApproval, productsAwaitingReview, failedPayments },
    ordersByDay: keys.map((date) => ({
      date,
      orders: byDay.get(date)?.orders ?? 0,
      amount: byDay.get(date)?.amount ?? 0,
    })),
    topSellers: topRows.map((row) => ({
      sellerId: row._id.toString(),
      storeName: sellerById.get(row._id.toString())?.storeName ?? "Seller",
      slug: sellerById.get(row._id.toString())?.slug ?? "",
      orders: row.orders,
      amount: row.amount,
      commission: row.commission,
    })),
  };
}