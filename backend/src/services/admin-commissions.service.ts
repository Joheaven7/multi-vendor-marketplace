import { Commission } from "../models/Commission";
import { Seller } from "../models/Seller";
import { SellerOrder } from "../models/SellerOrder";
import { buildPaginationMeta, getSkip } from "../utils/pagination";
import type { AdminCommissionQuery } from "../validators/finance.validator";

export async function listAdminCommissions(query: AdminCommissionQuery) {
  const { page, limit, status } = query;
  const filter: Record<string, unknown> = {};
  if (status) filter.status = status;

  const [records, total, totalRows] = await Promise.all([
    Commission.find(filter).sort({ createdAt: -1, _id: -1 }).skip(getSkip(page, limit)).limit(limit),
    Commission.countDocuments(filter),
    // Totals always cover every record, whatever filter is applied.
    Commission.aggregate<{ _id: string; amount: number; count: number }>([
      { $group: { _id: "$status", amount: { $sum: "$commissionAmount" }, count: { $sum: 1 } } },
    ]),
  ]);

  const [sellerOrders, sellers] = await Promise.all([
    SellerOrder.find({ _id: { $in: records.map((record) => record.sellerOrder) } }).select("orderNumber status"),
    Seller.find({ _id: { $in: records.map((record) => record.seller) } }).select("storeName"),
  ]);
  const orderById = new Map(sellerOrders.map((order) => [order.id, order]));
  const storeById = new Map(sellers.map((seller) => [seller.id, seller.storeName]));
  const totalsByStatus = new Map(totalRows.map((row) => [row._id, row]));

  const amountOf = (status: string) => ({
    amount: totalsByStatus.get(status)?.amount ?? 0,
    count: totalsByStatus.get(status)?.count ?? 0,
  });

  return {
    totals: { PENDING: amountOf("PENDING"), EARNED: amountOf("EARNED"), CANCELLED: amountOf("CANCELLED") },
    items: records.map((record) => {
      const order = orderById.get(record.sellerOrder.toString());
      return {
        id: record.id,
        sellerOrderId: record.sellerOrder.toString(),
        sellerOrderNumber: order?.orderNumber ?? "",
        orderId: record.order.toString(),
        orderStatus: order?.status ?? "CANCELLED",
        seller: { id: record.seller.toString(), storeName: storeById.get(record.seller.toString()) ?? "Seller" },
        orderAmount: record.orderAmount,
        ratePercent: record.ratePercent,
        commissionAmount: record.commissionAmount,
        status: record.status,
        earnedAt: record.earnedAt ?? null,
      };
    }),
    pagination: buildPaginationMeta(page, limit, total),
  };
}