import type { PaginationMeta } from "@/features/orders/types";

export type NotificationType =
  | "ORDER_PLACED"
  | "ORDER_CONFIRMED"
  | "ORDER_SHIPPED"
  | "ORDER_DELIVERED"
  | "ORDER_CANCELLED"
  | "NEW_ORDER"
  | "SELLER_ORDER_CANCELLED"
  | "LOW_STOCK"
  | "PRODUCT_APPROVED"
  | "PRODUCT_REJECTED"
  | "PRODUCT_HIDDEN"
  | "SELLER_APPROVED"
  | "SELLER_REJECTED"
  | "SELLER_SUSPENDED"
  | "SELLER_REACTIVATED"
  | "SELLER_APPLICATION"
  | "PRODUCT_SUBMITTED";

export type AppNotification = {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  /** A page inside the app. */
  link?: string;
  read: boolean;
  createdAt: string;
};

export type NotificationPage = {
  items: AppNotification[];
  unreadCount: number;
  pagination: PaginationMeta;
};

export type NotificationQuery = { unread?: boolean; page: number; limit: number };