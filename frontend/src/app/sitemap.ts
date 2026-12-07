import type { MetadataRoute } from "next";
import { serverGet } from "@/lib/server-api";
import { siteConfig } from "@/lib/site";

type SitemapPayload = {
  products: { slug: string; updatedAt: string }[];
  categories: { slug: string; updatedAt: string }[];
  stores: { slug: string; updatedAt: string }[];
};

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteConfig.url;
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: "daily", priority: 1 },
    { url: `${base}/shop`, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/become-seller`, changeFrequency: "monthly", priority: 0.6 },
  ];

  const data = await serverGet<SitemapPayload>("/sitemap");
  if (!data) return staticRoutes;

  return [
    ...staticRoutes,
    ...data.categories.map((category) => ({
      url: `${base}/category/${encodeURIComponent(category.slug)}`,
      lastModified: new Date(category.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...data.stores.map((store) => ({
      url: `${base}/store/${encodeURIComponent(store.slug)}`,
      lastModified: new Date(store.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...data.products.map((product) => ({
      url: `${base}/product/${encodeURIComponent(product.slug)}`,
      lastModified: new Date(product.updatedAt),
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
  ];
}
