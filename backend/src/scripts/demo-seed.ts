import { Types, type HydratedDocument } from "mongoose";
import { Address } from "../models/Address";
import { Brand } from "../models/Brand";
import { Cart } from "../models/Cart";
import { Category } from "../models/Category";
import { Commission } from "../models/Commission";
import { Counter } from "../models/Counter";
import { Order } from "../models/Order";
import { Review } from "../models/Review";
import { Wishlist } from "../models/Wishlist";
import { Notification } from "../models/Notification";
import { OrderItem } from "../models/OrderItem";
import { Payment } from "../models/Payment";
import { Product } from "../models/Product";
import { ProductVariant } from "../models/ProductVariant";
import { Seller, type ISeller } from "../models/Seller";
import { SellerOrder } from "../models/SellerOrder";
import { User, type Role } from "../models/User";
import { ORDER_COUNTER_KEY } from "../services/orders/order-number";
import { hashPassword } from "../utils/password";
import { calculateProductStats } from "../utils/pricing";
import { slugify } from "../utils/slug";
import { variantKey } from "../utils/variants";
import {
  DEMO_BRANDS,
  DEMO_CATEGORIES,
  DEMO_CUSTOMER,
  DEMO_PASSWORD,
  DEMO_PRODUCTS,
  DEMO_SELLERS,
  demoImages,
} from "./demo-data";

export type SeedCounts = {
  categories: number;
  brands: number;
  users: number;
  sellers: number;
  products: number;
};

/**
 * Creates the demo catalogue, accounts and products. Safe to run again: anything that
 * already exists (matched by slug or email) is left untouched.
 * It never connects to the database itself, so tests can run it too.
 */
export async function seedDemoData(): Promise<SeedCounts> {
  const created: SeedCounts = { categories: 0, brands: 0, users: 0, sellers: 0, products: 0 };

  /* ------------------------------- categories ------------------------------- */
  const categoryIds = new Map<string, Types.ObjectId>();

  const ensureCategory = async (slug: string, name: string, parent: Types.ObjectId | null, sortOrder: number) => {
    let category = await Category.findOne({ slug });
    if (!category) {
      category = await Category.create({ slug, name, parent, sortOrder });
      created.categories += 1;
    }
    categoryIds.set(slug, category._id);
    return category;
  };

  for (const [topIndex, top] of DEMO_CATEGORIES.entries()) {
    const parent = await ensureCategory(top.slug, top.name, null, topIndex + 1);
    for (const [childIndex, child] of top.children.entries()) {
      await ensureCategory(child.slug, child.name, parent._id, childIndex + 1);
    }
  }

  /* --------------------------------- brands --------------------------------- */
  const brandIds = new Map<string, Types.ObjectId>();

  for (const brand of DEMO_BRANDS) {
    let doc = await Brand.findOne({ slug: brand.slug });
    if (!doc) {
      doc = await Brand.create(brand);
      created.brands += 1;
    }
    brandIds.set(brand.slug, doc._id);
  }

  /* ---------------------------------- users --------------------------------- */
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  const ensureUser = async (name: string, email: string, role: Role) => {
    let user = await User.findOne({ email });
    if (!user) {
      user = await User.create({ name, email, passwordHash, role });
      created.users += 1;
    }
    return user;
  };

  await ensureUser(DEMO_CUSTOMER.name, DEMO_CUSTOMER.email, "CUSTOMER");

  /* --------------------------------- sellers -------------------------------- */
  const admin = await User.findOne({ role: "ADMIN" }).select("_id");
  const sellers = new Map<string, HydratedDocument<ISeller>>();

  for (const def of DEMO_SELLERS) {
    const owner = await ensureUser(def.owner.name, def.owner.email, def.status === "ACTIVE" ? "SELLER" : "CUSTOMER");

    let seller = await Seller.findOne({ user: owner._id });
    if (!seller) {
      seller = await Seller.create({
        user: owner._id,
        storeName: def.storeName,
        slug: slugify(def.storeName),
        description: def.description,
        businessName: def.businessName,
        phone: def.phone,
        tinNumber: def.tinNumber,
        address: def.address,
        status: def.status,
        ...(def.status === "ACTIVE" ? { reviewedBy: admin?._id, reviewedAt: new Date() } : {}),
      });
      created.sellers += 1;
    }
    sellers.set(def.key, seller);
  }

  /* -------------------------------- products -------------------------------- */
  for (const def of DEMO_PRODUCTS) {
    const slug = slugify(def.name);
    if (await Product.exists({ slug })) continue;

    const seller = sellers.get(def.seller);
    const category = categoryIds.get(def.category);
    const brand = def.brand ? brandIds.get(def.brand) : undefined;
    if (!seller || !category || (def.brand && !brand)) {
      throw new Error(`Demo product "${def.name}" references an unknown seller, category or brand`);
    }

    const moderated = def.status === "PUBLISHED" || def.status === "REJECTED";

    const product = await Product.create({
      seller: seller._id,
      name: def.name,
      slug,
      description: def.description,
      category,
      brand,
      images: demoImages(def.name),
      specifications: def.specifications,
      options: def.options,
      discountPercent: def.discountPercent,
      lowStockThreshold: def.lowStockThreshold,
      status: def.status,
      moderationReason: def.moderationReason,
      ...(moderated ? { moderatedBy: admin?._id, moderatedAt: new Date() } : {}),
      isSellerActive: seller.status === "ACTIVE",
      ...calculateProductStats(def.variants, def.discountPercent),
    });

    await ProductVariant.create(
      def.variants.map((variant) => {
        const optionValues = Object.entries(variant.optionValues).map(([name, value]) => ({ name, value }));
        return {
          product: product._id,
          seller: seller._id,
          sku: variant.sku,
          key: variantKey(optionValues),
          optionValues,
          price: variant.price,
          stock: variant.stock,
        };
      }),
    );
    created.products += 1;
  }

  return created;
}

/**
 * Removes the demo accounts and everything they own: sellers, products, variants, and the orders
 * that involve them. Categories and brands are kept: they are harmless and other data may use them.
 * When no orders are left, the order numbers start again at 1001.
 */
export async function resetDemoData() {
  const emails = [DEMO_CUSTOMER.email, ...DEMO_SELLERS.map((seller) => seller.owner.email)];

  const users = await User.find({ email: { $in: emails } }).select("_id");
  const userIds = users.map((user) => user._id);

  const sellers = await Seller.find({ user: { $in: userIds } }).select("_id");
  const sellerIds = sellers.map((seller) => seller._id);

  /* ---- orders: every part that involves a demo seller or the demo customer ---- */
  const involved = { $or: [{ seller: { $in: sellerIds } }, { user: { $in: userIds } }] };
  const parts = await SellerOrder.find(involved).select("order");
  const orderIds = [...new Set(parts.map((part) => part.order.toString()))].map((id) => new Types.ObjectId(id));

  await OrderItem.deleteMany({ $or: [{ seller: { $in: sellerIds } }, { order: { $in: orderIds } }] });
  await Commission.deleteMany({ $or: [{ seller: { $in: sellerIds } }, { order: { $in: orderIds } }] });
  const removedParts = await SellerOrder.deleteMany(involved);

  // A parent order goes only when none of its seller orders are left (someone else's order that
  // also contained a demo seller's items keeps its other parts).
  let removedOrders = 0;
  for (const orderId of orderIds) {
    if ((await SellerOrder.countDocuments({ order: orderId })) > 0) continue;
    const order = await Order.findById(orderId).select("payment");
    if (order) await Payment.deleteOne({ _id: order.payment });
    await Order.deleteOne({ _id: orderId });
    removedOrders += 1;
  }
  await Payment.deleteMany({ user: { $in: userIds } });
  await Cart.deleteMany({ user: { $in: userIds } });
  await Address.deleteMany({ user: { $in: userIds } });
     await Notification.deleteMany({ user: { $in: userIds } });
  await Review.deleteMany({ $or: [{ user: { $in: userIds } }, { seller: { $in: sellerIds } }] });
  await Wishlist.deleteMany({ user: { $in: userIds } }); 
  await Notification.deleteMany({ user: { $in: userIds } });
  if ((await Order.countDocuments()) === 0) await Counter.deleteOne({ key: ORDER_COUNTER_KEY });

  /* ---- catalogue and accounts ---- */
  const variants = await ProductVariant.deleteMany({ seller: { $in: sellerIds } });
  const products = await Product.deleteMany({ seller: { $in: sellerIds } });
  await Seller.deleteMany({ _id: { $in: sellerIds } });
  await User.deleteMany({ _id: { $in: userIds } });

  return {
    users: userIds.length,
    sellers: sellerIds.length,
    products: products.deletedCount,
    variants: variants.deletedCount,
    orders: removedOrders,
    sellerOrders: removedParts.deletedCount,
  };
}