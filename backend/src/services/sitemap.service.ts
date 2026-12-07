import { Category } from "../models/Category";
import { Product } from "../models/Product";
import { Seller } from "../models/Seller";
import { PUBLIC_BASE_FILTER, getActiveCategoryIds } from "./public-catalog";

export type SitemapEntry = { slug: string; updatedAt: Date };

export type SitemapData = {
  products: SitemapEntry[];
  categories: SitemapEntry[];
  stores: SitemapEntry[];
};

/** Returns public product, category and store slugs for sitemap generation. */
export async function getSitemapData(): Promise<SitemapData> {
  const categoryIds = await getActiveCategoryIds();

  const [products, categories, stores] = await Promise.all([
    Product.find({ ...PUBLIC_BASE_FILTER, category: { $in: categoryIds } })
      .select("slug updatedAt")
      .sort({ updatedAt: -1 })
      .limit(5000)
      .lean(),
    Category.find({ isActive: true }).select("slug updatedAt").sort({ sortOrder: 1, name: 1 }).lean(),
    Seller.find({ status: "ACTIVE" }).select("slug updatedAt").sort({ updatedAt: -1 }).lean(),
  ]);

  return {
    products: products.map((p) => ({ slug: p.slug, updatedAt: p.updatedAt })),
    categories: categories.map((c) => ({ slug: c.slug, updatedAt: c.updatedAt })),
    stores: stores.map((s) => ({ slug: s.slug, updatedAt: s.updatedAt })),
  };
}
