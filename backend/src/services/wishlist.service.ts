import { MAX_WISHLIST_ITEMS } from "../constants/wishlist";
import { Product } from "../models/Product";
import { Wishlist } from "../models/Wishlist";
import { AppError } from "../utils/AppError";
import { buildPaginationMeta, getSkip } from "../utils/pagination";
import { PUBLIC_BASE_FILTER, buildProductCards, getActiveCategoryIds, type ProductCardDTO } from "./public-catalog";

/** Makes sure the person's wishlist document exists. Safe if two requests do this at once. */
async function ensureWishlist(userId: string) {
  try {
    await Wishlist.updateOne({ user: userId }, { $setOnInsert: { user: userId, items: [] } }, { upsert: true });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
}

async function countItems(userId: string): Promise<number> {
  const wishlist = await Wishlist.findOne({ user: userId }).select("items");
  return wishlist?.items.length ?? 0;
}

/** The ids of every saved product, newest first. One cheap call lets every heart show the right state. */
export async function listWishlistIds(userId: string): Promise<string[]> {
  const wishlist = await Wishlist.findOne({ user: userId }).select("items");
  return [...(wishlist?.items ?? [])].reverse().map((item) => item.product.toString());
}

/**
 * Saves a product. Adding it again changes nothing. Only products a customer could see in the shop
 * can be saved, so anything else is "not found", whatever id was sent.
 */
export async function addToWishlist(userId: string, productId: string) {
  const activeCategoryIds = await getActiveCategoryIds();
  const product = await Product.findOne({
    _id: productId,
    ...PUBLIC_BASE_FILTER,
    category: { $in: activeCategoryIds },
  }).select("_id");
  if (!product) throw AppError.notFound("Product not found");

  await ensureWishlist(userId);

  // One atomic update: it only adds when the product is not there yet AND there is room, so
  // simultaneous requests can neither duplicate a product nor go over the limit.
  const pushed = await Wishlist.updateOne(
    {
      user: userId,
      "items.product": { $ne: product._id },
      $expr: { $lt: [{ $size: "$items" }, MAX_WISHLIST_ITEMS] },
    },
    { $push: { items: { product: product._id, addedAt: new Date() } } },
  );

  if (pushed.matchedCount === 0) {
    const alreadySaved = await Wishlist.exists({ user: userId, "items.product": product._id });
    if (!alreadySaved) {
      throw new AppError(
        409,
        "WISHLIST_FULL",
        `Your wishlist can hold up to ${MAX_WISHLIST_ITEMS} products. Remove one to save another.`,
      );
    }
  }

  return { saved: true, count: await countItems(userId) };
}

/** Removes a product. Removing something that is not there is not an error. */
export async function removeFromWishlist(userId: string, productId: string) {
  await Wishlist.updateOne({ user: userId }, { $pull: { items: { product: productId } } });
  return { saved: false, count: await countItems(userId) };
}

export type WishlistItemDTO = {
  productId: string;
  addedAt: Date;
  /** False when the product was hidden, deleted or its store suspended after it was saved. */
  available: boolean;
  /** Nothing is revealed about a product that is no longer available. */
  product: ProductCardDTO | null;
};

export async function listWishlist(userId: string, query: { page: number; limit: number }) {
  const { page, limit } = query;

  const wishlist = await Wishlist.findOne({ user: userId }).select("items");
  const newestFirst = [...(wishlist?.items ?? [])].reverse();
  const pageItems = newestFirst.slice(getSkip(page, limit), getSkip(page, limit) + limit);

  const activeCategoryIds = await getActiveCategoryIds();
  const products = await Product.find({
    _id: { $in: pageItems.map((item) => item.product) },
    ...PUBLIC_BASE_FILTER,
    category: { $in: activeCategoryIds },
  });
  const cards = await buildProductCards(products);
  const cardById = new Map(cards.map((card) => [card.id, card]));

  const items: WishlistItemDTO[] = pageItems.map((item) => {
    const card = cardById.get(item.product.toString());
    return {
      productId: item.product.toString(),
      addedAt: item.addedAt,
      available: Boolean(card),
      product: card ?? null,
    };
  });

  return { items, pagination: buildPaginationMeta(page, limit, newestFirst.length) };
}