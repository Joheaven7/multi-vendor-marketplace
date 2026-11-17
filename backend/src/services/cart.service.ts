import { Types, type ClientSession, type HydratedDocument } from "mongoose";
import { MAX_CART_LINES, MAX_QUANTITY_PER_LINE } from "../constants/limits";
import { Cart } from "../models/Cart";
import { Product, type IProduct } from "../models/Product";
import { ProductVariant, type IProductVariant } from "../models/ProductVariant";
import { Seller } from "../models/Seller";
import type { AddToCartInput } from "../validators/cart.validator";
import { AppError } from "../utils/AppError";
import { calculateFinalPrice } from "../utils/pricing";
import { PUBLIC_BASE_FILTER, getActiveCategoryIds } from "./public-catalog";
import { getSettings } from "./settings.service";

/* ---------------------------------- types --------------------------------- */

export type CartIssueCode = "UNAVAILABLE" | "OUT_OF_STOCK" | "INSUFFICIENT_STOCK" | "PRICE_CHANGED";

export type CartIssue = {
  code: CartIssueCode;
  message: string;
  availableQuantity?: number;
  previousPrice?: number;
};

/** These stop a customer from checking out. A price change does not (they see the new price). */
const BLOCKING = new Set<CartIssueCode>(["UNAVAILABLE", "OUT_OF_STOCK", "INSUFFICIENT_STOCK"]);

export type CartLineDTO = {
  variantId: string;
  productId: string | null;
  productSlug: string | null;
  productName: string;
  image: string | null;
  /** e.g. "Black / M". Empty for products without options. */
  optionSummary: string;
  unitPrice: number;
  unitFinalPrice: number;
  discountPercent: number;
  quantity: number;
  /** The most the customer can ask for right now (stock, capped). 0 when unavailable. */
  maxQuantity: number;
  lineTotal: number;
  /** False when the line cannot be bought as it is. Such lines are left out of the totals. */
  purchasable: boolean;
  issues: CartIssue[];
};

export type CartGroupDTO = {
  seller: { id: string; storeName: string; slug: string };
  lines: CartLineDTO[];
  subtotal: number;
  deliveryFee: number;
  total: number;
};

export type CartDTO = {
  groups: CartGroupDTO[];
  /** Total number of items (sum of quantities), for the header badge. */
  itemCount: number;
  subtotal: number;
  deliveryTotal: number;
  total: number;
  deliveryFeePerSeller: number;
  canCheckout: boolean;
  hasIssues: boolean;
};

function emptyCart(deliveryFee: number): CartDTO {
  return {
    groups: [],
    itemCount: 0,
    subtotal: 0,
    deliveryTotal: 0,
    total: 0,
    deliveryFeePerSeller: deliveryFee,
    canCheckout: false,
    hasIssues: false,
  };
}

/* ------------------------------ reading the cart ----------------------------- */

type VariantDocument = HydratedDocument<IProductVariant>;
type ProductDocument = HydratedDocument<IProduct>;

/** One cart line together with the documents it was calculated from (used to create orders). */
export type CartEntry = {
  line: CartLineDTO;
  seller: CartGroupDTO["seller"];
  variant?: VariantDocument;
  product?: ProductDocument;
};

type LoadOptions = {
  /** Reads inside a transaction see a consistent snapshot. */
  session?: ClientSession;
  /** Pass the fee when reading inside a transaction (the settings are loaded before it starts). */
  deliveryFee?: number;
};

/**
 * Loads the cart with live prices, live stock and every problem flagged.
 * Both the cart page and the order engine use this, so they can never disagree.
 */
export async function loadCartEntries(
  userId: string,
  options: LoadOptions = {},
): Promise<{ entries: CartEntry[]; deliveryFee: number }> {
  const session = options.session ?? null;
  const deliveryFee = options.deliveryFee ?? (await getSettings()).deliveryFee;

  const cart = await Cart.findOne({ user: userId }).session(session);
  const items = cart?.items ?? [];
  if (items.length === 0) return { entries: [], deliveryFee };

  const variants = await ProductVariant.find({ _id: { $in: items.map((item) => item.variant) } }).session(session);
  const variantById = new Map<string, VariantDocument>(variants.map((v) => [v.id, v]));

  const products = await Product.find({
    _id: { $in: [...new Set(variants.map((v) => v.product.toString()))] },
  }).session(session);
  const productById = new Map<string, ProductDocument>(products.map((p) => [p.id, p]));

  const sellers = await Seller.find({ _id: { $in: [...new Set(products.map((p) => p.seller.toString()))] } })
    .select("storeName slug status")
    .session(session);
  const sellerById = new Map(sellers.map((s) => [s.id, s]));

  const activeCategories = new Set((await getActiveCategoryIds()).map((id) => id.toString()));

  const entries = items.map((item): CartEntry => {
    const variant = variantById.get(item.variant.toString());
    const product = variant ? productById.get(variant.product.toString()) : undefined;
    const seller = product ? sellerById.get(product.seller.toString()) : undefined;

    const visible = Boolean(
      variant?.isActive &&
        product &&
        product.status === "PUBLISHED" &&
        product.isSellerActive &&
        !product.deletedAt &&
        activeCategories.has(product.category.toString()) &&
        seller?.status === "ACTIVE",
    );

    const stock = variant?.stock ?? 0;
    const unitFinalPrice = variant && product ? calculateFinalPrice(variant.price, product.discountPercent) : 0;
    const maxQuantity = visible ? Math.min(stock, MAX_QUANTITY_PER_LINE) : 0;

    const issues: CartIssue[] = [];
    if (!visible) {
      issues.push({ code: "UNAVAILABLE", message: "This item is no longer available." });
    } else if (stock <= 0) {
      issues.push({ code: "OUT_OF_STOCK", message: "This item is out of stock." });
    } else if (item.quantity > maxQuantity) {
      issues.push({
        code: "INSUFFICIENT_STOCK",
        message: maxQuantity === 1 ? "Only 1 is available." : `Only ${maxQuantity} are available.`,
        availableQuantity: maxQuantity,
      });
    }
    if (visible && unitFinalPrice !== item.priceWhenAdded) {
      issues.push({
        code: "PRICE_CHANGED",
        message: "The price of this item has changed since you added it.",
        previousPrice: item.priceWhenAdded,
      });
    }

    const line: CartLineDTO = {
      variantId: item.variant.toString(),
      productId: product?.id ?? null,
      productSlug: product?.slug ?? null,
      productName: product?.name ?? "Unavailable item",
      image: product?.images[0]?.url ?? null,
      optionSummary: variant?.optionValues.map((o) => o.value).join(" / ") ?? "",
      unitPrice: variant?.price ?? 0,
      unitFinalPrice,
      discountPercent: product?.discountPercent ?? 0,
      quantity: item.quantity,
      maxQuantity,
      lineTotal: unitFinalPrice * item.quantity,
      purchasable: issues.every((issue) => !BLOCKING.has(issue.code)),
      issues,
    };

    return {
      line,
      variant,
      product,
      seller: seller
        ? { id: seller.id, storeName: seller.storeName, slug: seller.slug }
        : { id: "unavailable", storeName: "Unavailable items", slug: "" },
    };
  });

  return { entries, deliveryFee };
}

/** Groups the lines by seller, with one delivery fee per seller, and adds up the totals. */
export function buildCartDTO(entries: CartEntry[], deliveryFee: number): CartDTO {
  if (entries.length === 0) return emptyCart(deliveryFee);

  // Keep the order in which the customer added things.
  const groupMap = new Map<string, CartGroupDTO>();
  for (const { line, seller } of entries) {
    const group = groupMap.get(seller.id) ?? { seller, lines: [], subtotal: 0, deliveryFee: 0, total: 0 };
    group.lines.push(line);
    groupMap.set(seller.id, group);
  }

  const groups = [...groupMap.values()].map((group) => {
    const buyable = group.lines.filter((line) => line.purchasable);
    const subtotal = buyable.reduce((sum, line) => sum + line.lineTotal, 0);
    // A seller whose items cannot be bought does not add a delivery fee.
    const fee = buyable.length > 0 ? deliveryFee : 0;
    return { ...group, subtotal, deliveryFee: fee, total: subtotal + fee };
  });

  const allLines = groups.flatMap((group) => group.lines);
  const subtotal = groups.reduce((sum, group) => sum + group.subtotal, 0);
  const deliveryTotal = groups.reduce((sum, group) => sum + group.deliveryFee, 0);

  return {
    groups,
    itemCount: allLines.reduce((sum, line) => sum + line.quantity, 0),
    subtotal,
    deliveryTotal,
    total: subtotal + deliveryTotal,
    deliveryFeePerSeller: deliveryFee,
    canCheckout: allLines.length > 0 && allLines.every((line) => line.purchasable),
    hasIssues: allLines.some((line) => line.issues.length > 0),
  };
}

export async function loadCartView(userId: string): Promise<CartDTO> {
  const { entries, deliveryFee } = await loadCartEntries(userId);
  return buildCartDTO(entries, deliveryFee);
}

/* ------------------------------ changing the cart ----------------------------- */

const quantityLimit = (limit: number, current?: number) =>
  new AppError(
    409,
    "QUANTITY_LIMIT",
    current
      ? `You already have ${current} in your cart. You can have at most ${limit}.`
      : `You can add at most ${limit} of this item.`,
    { available: limit },
  );

/** The variant, if a customer can buy it right now. Otherwise "not available". */
async function loadSellableVariant(variantId: string) {
  const variant = await ProductVariant.findOne({ _id: variantId, isActive: true });
  if (!variant) throw AppError.notFound("This item is not available");

  const [product, seller, activeCategoryIds] = await Promise.all([
    Product.findOne({ _id: variant.product, ...PUBLIC_BASE_FILTER }),
    Seller.findById(variant.seller).select("status user"),
    getActiveCategoryIds(),
  ]);

  if (!product || seller?.status !== "ACTIVE" || !activeCategoryIds.some((id) => id.equals(product.category))) {
    throw AppError.notFound("This item is not available");
  }

  return {
    variant,
    seller,
    finalPrice: calculateFinalPrice(variant.price, product.discountPercent),
    limit: Math.min(variant.stock, MAX_QUANTITY_PER_LINE),
  };
}

/** Makes sure the user's cart document exists. Safe if two requests do this at once. */
async function ensureCart(userId: string) {
  try {
    await Cart.updateOne({ user: userId }, { $setOnInsert: { user: userId, items: [] } }, { upsert: true });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
}

export async function addItem(userId: string, input: AddToCartInput): Promise<CartDTO> {
  const { variant, seller, finalPrice, limit } = await loadSellableVariant(input.variantId);

  if (seller?.user.toString() === userId) {
    throw new AppError(400, "OWN_PRODUCT", "You cannot buy your own products");
  }
  if (limit <= 0) throw new AppError(409, "OUT_OF_STOCK", "This item is out of stock");
  if (input.quantity > limit) throw quantityLimit(limit);

  await ensureCart(userId);

  // Both writes below are single atomic updates, so simultaneous clicks cannot lose quantity.
  const increase = () =>
    Cart.updateOne(
      {
        user: userId,
        items: { $elemMatch: { variant: variant._id, quantity: { $lte: limit - input.quantity } } },
      },
      { $inc: { "items.$.quantity": input.quantity }, $set: { "items.$.priceWhenAdded": finalPrice } },
    );

  for (let attempt = 0; attempt < 3; attempt += 1) {
    // 1) The item is already in the cart: add to it, but never beyond the limit.
    if ((await increase()).modifiedCount === 1) return loadCartView(userId);

    const current = await Cart.findOne({ user: userId }).select("items");
    const existing = current?.items.find((item) => item.variant.equals(variant._id));

    if (existing) {
      if (existing.quantity + input.quantity > limit) throw quantityLimit(limit, existing.quantity);
      continue; // changed under us: try again
    }

    if ((current?.items.length ?? 0) >= MAX_CART_LINES) {
      throw new AppError(409, "CART_FULL", `Your cart can hold up to ${MAX_CART_LINES} different items`);
    }

    // 2) A new line. The filter fails if another request just added the same line.
    const pushed = await Cart.updateOne(
      { user: userId, "items.variant": { $ne: variant._id } },
      {
        $push: {
          items: {
            variant: variant._id,
            quantity: input.quantity,
            priceWhenAdded: finalPrice,
            addedAt: new Date(),
          },
        },
      },
    );
    if (pushed.modifiedCount === 1) return loadCartView(userId);
  }

  throw new AppError(409, "CART_BUSY", "Your cart changed at the same time. Please try again.");
}

export async function updateItem(userId: string, variantId: string, quantity: number): Promise<CartDTO> {
  const { finalPrice, limit } = await loadSellableVariant(variantId);

  if (limit <= 0) throw new AppError(409, "OUT_OF_STOCK", "This item is out of stock");
  if (quantity > limit) throw quantityLimit(limit);

  const result = await Cart.updateOne(
    { user: userId, "items.variant": variantId },
    { $set: { "items.$.quantity": quantity, "items.$.priceWhenAdded": finalPrice } },
  );
  if (result.matchedCount === 0) throw AppError.notFound("That item is not in your cart");

  return loadCartView(userId);
}

export async function removeItem(userId: string, variantId: string): Promise<CartDTO> {
  // Match on the item itself: Mongoose always touches `updatedAt`, so "modified" is not a reliable signal.
  const result = await Cart.updateOne(
    { user: userId, "items.variant": variantId },
    { $pull: { items: { variant: variantId } } },
  );
  if (result.matchedCount === 0) throw AppError.notFound("That item is not in your cart");

  return loadCartView(userId);
}

export async function clearCart(userId: string): Promise<CartDTO> {
  await Cart.updateOne({ user: userId }, { $set: { items: [] } });
  return loadCartView(userId);
}

/** "I have seen the new prices": the current prices become the ones the cart remembers. */
export async function acknowledgePrices(userId: string): Promise<CartDTO> {
  const view = await loadCartView(userId);

  const changed = view.groups
    .flatMap((group) => group.lines)
    .filter((line) => line.issues.some((issue) => issue.code === "PRICE_CHANGED"));

  if (changed.length > 0) {
    await Cart.bulkWrite(
      changed.map((line) => ({
        updateOne: {
          filter: { user: new Types.ObjectId(userId), "items.variant": new Types.ObjectId(line.variantId) },
          update: { $set: { "items.$.priceWhenAdded": line.unitFinalPrice } },
        },
      })),
    );
  }
  return loadCartView(userId);
}