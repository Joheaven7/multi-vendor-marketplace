import { Types } from "mongoose";
import { OrderItem } from "../../models/OrderItem";
import type { OrderStatus } from "../../models/order-types";
import { ProductVariant } from "../../models/ProductVariant";
import { SellerOrder } from "../../models/SellerOrder";
import { lastDays } from "../../utils/dates";
import type { DashboardQuery } from "../../validators/stats.validator";
import { getSellerDashboard } from "./seller-stats.service";

const NOT_COUNTED: OrderStatus[] = ["CANCELLED", "FAILED"];

export async function getSellerAnalytics(sellerId: string, query: DashboardQuery, now: Date = new Date()) {
  const seller = new Types.ObjectId(sellerId);
  const { from } = lastDays(query.days, now);

  // Totals and the daily chart come from the same numbers as the overview.
  const dashboard = await getSellerDashboard(sellerId, query, now);

  const perProduct = await SellerOrder.aggregate<{
    _id: Types.ObjectId;
    name: string;
    slug: string;
    unitsSold: number;
    revenue: number;
    orders: number;
  }>([
    { $match: { seller, status: { $nin: NOT_COUNTED }, createdAt: { $gte: from, $lte: now } } },
    { $lookup: { from: OrderItem.collection.name, localField: "_id", foreignField: "sellerOrder", as: "items" } },
    { $unwind: "$items" },
    {
      $group: {
        _id: "$items.product",
        name: { $first: "$items.productName" },
        slug: { $first: "$items.productSlug" },
        unitsSold: { $sum: "$items.quantity" },
        revenue: { $sum: "$items.lineTotal" },
        orderIds: { $addToSet: "$_id" },
      },
    },
    { $project: { name: 1, slug: 1, unitsSold: 1, revenue: 1, orders: { $size: "$orderIds" } } },
    { $sort: { revenue: -1, _id: 1 } },
    { $limit: 50 },
  ]);

  const stock = await ProductVariant.aggregate<{ _id: Types.ObjectId; stockOnHand: number }>([
    { $match: { seller, isActive: true } },
    { $group: { _id: "$product", stockOnHand: { $sum: "$stock" } } },
  ]);
  const stockByProduct = new Map(stock.map((row) => [row._id.toString(), row.stockOnHand]));

  return {
    period: dashboard.period,
    totals: dashboard.sales,
    salesByDay: dashboard.salesByDay,
    products: perProduct.map((row) => ({
      productId: row._id.toString(),
      name: row.name,
      slug: row.slug,
      unitsSold: row.unitsSold,
      revenue: row.revenue,
      orders: row.orders,
      stockOnHand: stockByProduct.get(row._id.toString()) ?? 0,
    })),
  };
}