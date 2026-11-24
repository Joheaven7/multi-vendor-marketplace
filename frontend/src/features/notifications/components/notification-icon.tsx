import {
  Bell,
  ClipboardList,
  Package,
  PackageCheck,
  PackageX,
  ShoppingBag,
  Store,
  Tag,
  TriangleAlert,
  Truck,
  type LucideIcon,
} from "lucide-react";
import type { NotificationType } from "../types";

const ICONS: Record<NotificationType, LucideIcon> = {
  ORDER_PLACED: Package,
  ORDER_CONFIRMED: Package,
  ORDER_SHIPPED: Truck,
  ORDER_DELIVERED: PackageCheck,
  ORDER_CANCELLED: PackageX,
  NEW_ORDER: ShoppingBag,
  SELLER_ORDER_CANCELLED: PackageX,
  LOW_STOCK: TriangleAlert,
  PRODUCT_APPROVED: Tag,
  PRODUCT_REJECTED: Tag,
  PRODUCT_HIDDEN: Tag,
  SELLER_APPROVED: Store,
  SELLER_REJECTED: Store,
  SELLER_SUSPENDED: Store,
  SELLER_REACTIVATED: Store,
  SELLER_APPLICATION: ClipboardList,
  PRODUCT_SUBMITTED: ClipboardList,
};

/** Decorative: the title already says what happened. */
export function NotificationIcon({ type, className }: { type: NotificationType; className?: string }) {
  const Icon = ICONS[type] ?? Bell;
  return <Icon className={className} aria-hidden />;
}