import { Types } from "mongoose";
import { LOW_STOCK_THRESHOLD } from "../../constants/stock";
import { Commission } from "../../models/Commission";
import { OrderItem } from "../../models/OrderItem";
import type { CommissionStatus, OrderStatus } from "../../models/order-types";
import { Product } from "../../models/Product";
import { ProductVariant } from "../../models/ProductVariant";
import { SellerOrder } from "../../models/SellerOrder";
import { ADDIS_TIMEZONE, lastDays } from "../../utils/dates";
import { buildPaginationMeta, getSkip } from "../../utils/pagination";
import type { DashboardQuery, EarningsQuery } from "../../validators/stats.validator";

/**
 * Definitions (they are also written on the screens):
 *  - Sales: the item subtotals of seller orders that are not cancelled or failed.
 *  - Earned: what the seller receives for delivered orders (items minus commission, plus the delivery fee).
 *  - Pending: the same, for orders that are still open.
 * Every query starts from the seller id that comes from the session.
 */

const OPEN_STATUSES = ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED"] as const;
const NOT_COUNTED: OrderStatus[] = ["CANCELLED", "FAILED"];
const PRODUCT_STATUSES = ["DRAFT", "PENDING_REVIEW", "PUBLISHED", "REJECTED", "HIDDEN"] as const;

/** What a seller receives for one commission record. */
const PAYOUT = { $add: ["$sellerEarnings", "$deliveryFee"] };

type Money = { amount: number; count: number };

function countBy<T extends string>(rows: { _id: T; count: number }[], keys: readonly T[]): Record<T, number> {
  const result = Object.fromEntries(keys.map((key) => [key, 0])) as Record<T, number>;
  for (const row of rows) if (row._id in result) result[row._id] = row.count;
  return result;
}

/* -------------------------------------------------------------------------- */
/*  Dashboard                                                                  */
/* -------------------------------------------------------------------------- */

export async function getSellerDashboard(sellerId: string, query: DashboardQuery, now: Date = new Date()) {
  const seller = new Types.ObjectId(sellerId);
  const { from, keys } = lastDays(query.days, now);
  const inPeriod = { seller, createdAt: { $gte: from, $lte: now }, status: { $nin: NOT_COUNTED } };

  const publishedProductIds = (await Product.distinct("_id", {
    seller,
    deletedAt: null,
    status: "PUBLISHED",
  })) as Types.ObjectId[];
  const lowStockScope = { product: { $in: publishedProductIds }, isActive: true };

  const [
    openRows,
    salesRows,
    dayRows,
    itemRows,
    topRows,
    earnedRows,
    earnedInPeriodRows,
    pendingRows,
    productRows,
    lowStockSummary,
  ] = await Promise.all([
    SellerOrder.aggregate<{ _id: OrderStatus; count: number }>([
      { $match: { seller, status: { $in: OPEN_STATUSES } } },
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
    SellerOrder.aggregate<{ itemsSold: number }>([
      { $match: inPeriod },
      { $lookup: { from: OrderItem.collection.name, localField: "_id", foreignField: "sellerOrder", as: "items" } },
      { $unwind: "$items" },
      { $group: { _id: null, itemsSold: { $sum: "$items.quantity" } } },
    ]),
    SellerOrder.aggregate<{
      _id: Types.ObjectId;
      name: string;
      slug: string;
      image?: string;
      unitsSold: number;
      amount: number;
    }>([
      { $match: inPeriod },
      { $lookup: { from: OrderItem.collection.name, localField: "_id", foreignField: "sellerOrder", as: "items" } },
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.product",
          name: { $first: "$items.productName" },
          slug: { $first: "$items.productSlug" },
          image: { $first: "$items.image" },
          unitsSold: { $sum: "$items.quantity" },
          amount: { $sum: "$items.lineTotal" },
        },
      },
      { $sort: { unitsSold: -1, amount: -1, _id: 1 } },
      { $limit: 5 },
    ]),
    Commission.aggregate<Money & { _id: null }>([
      { $match: { seller, status: "EARNED" } },
      { $group: { _id: null, amount: { $sum: PAYOUT }, count: { $sum: 1 } } },
    ]),
    Commission.aggregate<Money & { _id: null }>([
      { $match: { seller, status: "EARNED", earnedAt: { $gte: from, $lte: now } } },
      { $group: { _id: null, amount: { $sum: PAYOUT }, count: { $sum: 1 } } },
    ]),
    Commission.aggregate<Money & { _id: null }>([
      { $match: { seller, status: "PENDING" } },
      { $group: { _id: null, amount: { $sum: PAYOUT }, count: { $sum: 1 } } },
    ]),
    Product.aggregate<{ _id: (typeof PRODUCT_STATUSES)[number]; count: number }>([
      { $match: { seller, deletedAt: null } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    ProductVariant.aggregate<{
      counts: { lowStock: number; outOfStock: number }[];
      items: {
        _id: Types.ObjectId;
        productName: string;
        optionValues: { name: string; value: string }[];
        sku: string;
        stock: number;
        lowStockThreshold: number;
      }[];
    }>([
      { $match: lowStockScope },
      { $lookup: { from: Product.collection.name, localField: "product", foreignField: "_id", as: "productDoc" } },
      { $unwind: "$productDoc" },
      {
        $addFields: {
          threshold: { $ifNull: ["$productDoc.lowStockThreshold", LOW_STOCK_THRESHOLD] },
        },
      },
      { $match: { $expr: { $lte: ["$stock", "$threshold"] } } },
      { $sort: { stock: 1, _id: 1 } },
      {
        $facet: {
          counts: [
            {
              $group: {
                _id: null,
                outOfStock: { $sum: { $cond: [{ $eq: ["$stock", 0] }, 1, 0] } },
                lowStock: { $sum: { $cond: [{ $gt: ["$stock", 0] }, 1, 0] } },
              },
            },
          ],
          items: [
            { $limit: 5 },
            {
              $project: {
                productName: "$productDoc.name",
                optionValues: 1,
                sku: 1,
                stock: 1,
                lowStockThreshold: "$threshold",
              },
            },
          ],
        },
      },
    ]),
  ]);

  const lowCount = lowStockSummary[0]?.counts[0]?.lowStock ?? 0;
  const outCount = lowStockSummary[0]?.counts[0]?.outOfStock ?? 0;
  const lowVariants = lowStockSummary[0]?.items ?? [];

  const open = countBy(openRows, OPEN_STATUSES);
  const byDay = new Map(dayRows.map((row) => [row._id, row]));

  return {
    period: { days: query.days, from, to: now },
    orders: {
      /** Orders that still need the seller: not delivered, not cancelled. */
      toHandle: Object.values(open).reduce((sum, count) => sum + count, 0),
      open,
    },
    sales: {
      orders: salesRows[0]?.orders ?? 0,
      itemsSold: itemRows[0]?.itemsSold ?? 0,
      amount: salesRows[0]?.amount ?? 0,
    },
    earnings: {
      earnedInPeriod: earnedInPeriodRows[0]?.amount ?? 0,
      earnedTotal: earnedRows[0]?.amount ?? 0,
      pending: pendingRows[0]?.amount ?? 0,
    },
    catalog: {
      products: countBy(productRows, PRODUCT_STATUSES),
      lowStock: lowCount,
      outOfStock: outCount,
      lowStockThreshold: LOW_STOCK_THRESHOLD,
      lowStockItems: lowVariants.map((variant) => ({
        variantId: variant._id.toString(),
        productName: variant.productName,
        optionSummary: variant.optionValues.map((option) => option.value).join(" / "),
        sku: variant.sku,
        stock: variant.stock,
        lowStockThreshold: variant.lowStockThreshold,
      })),
    },
    salesByDay: keys.map((date) => ({
      date,
      orders: byDay.get(date)?.orders ?? 0,
      amount: byDay.get(date)?.amount ?? 0,
    })),
    topProducts: topRows.map((row) => ({
      productId: row._id.toString(),
      name: row.name,
      slug: row.slug,
      image: row.image ?? null,
      unitsSold: row.unitsSold,
      amount: row.amount,
    })),
  };
}

/* -------------------------------------------------------------------------- */
/*  Earnings                                                                   */
/* -------------------------------------------------------------------------- */

export async function getSellerEarnings(sellerId: string, query: EarningsQuery) {
  const { page, limit, status } = query;
  const seller = new Types.ObjectId(sellerId);

  // An order whose payment failed never counted as an order, so it never counts as earnings.
  const failedIds = (await SellerOrder.distinct("_id", { seller, status: "FAILED" })) as Types.ObjectId[];
  const scope = { seller, sellerOrder: { $nin: failedIds } };
  const filter = status ? { ...scope, status } : scope;

  const [totalRows, records, total] = await Promise.all([
    Commission.aggregate<{ _id: CommissionStatus; amount: number; count: number }>([
      { $match: scope },
      { $group: { _id: "$status", amount: { $sum: PAYOUT }, count: { $sum: 1 } } },
    ]),
    Commission.find(filter).sort({ createdAt: -1, _id: -1 }).skip(getSkip(page, limit)).limit(limit),
    Commission.countDocuments(filter),
  ]);

  const sellerOrders = await SellerOrder.find({ _id: { $in: records.map((record) => record.sellerOrder) } }).select(
    "orderNumber status createdAt",
  );
  const sellerOrderById = new Map(sellerOrders.map((order) => [order.id, order]));
  const totals = new Map(totalRows.map((row) => [row._id, row]));

  return {
    totals: {
      earned: { amount: totals.get("EARNED")?.amount ?? 0, count: totals.get("EARNED")?.count ?? 0 },
      pending: { amount: totals.get("PENDING")?.amount ?? 0, count: totals.get("PENDING")?.count ?? 0 },
      cancelled: { count: totals.get("CANCELLED")?.count ?? 0 },
    },
    items: records.map((record) => {
      const order = sellerOrderById.get(record.sellerOrder.toString());
      return {
        id: record.id,
        orderNumber: order?.orderNumber ?? "",
        orderStatus: order?.status ?? "CANCELLED",
        placedAt: order?.createdAt ?? record.createdAt,
        status: record.status,
        itemsAmount: record.orderAmount,
        commissionRatePercent: record.ratePercent,
        commissionAmount: record.commissionAmount,
        deliveryFee: record.deliveryFee,
        /** What the seller receives: items minus commission, plus the delivery fee. Nothing if cancelled. */
        youEarn: record.status === "CANCELLED" ? 0 : record.sellerEarnings + record.deliveryFee,
        earnedAt: record.earnedAt ?? null,
      };
    }),
    pagination: buildPaginationMeta(page, limit, total),
  };
}