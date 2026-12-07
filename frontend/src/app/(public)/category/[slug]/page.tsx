import { Suspense } from "react";
import type { Metadata } from "next";
import { ListingFallback } from "@/features/storefront/components/listing-skeleton";
import { CategoryView } from "@/features/storefront/components/category-view";
import { serverGet } from "@/lib/server-api";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const data = await serverGet<{ category: { name: string; description?: string; image?: { url: string } } }>(
    `/categories/${encodeURIComponent(slug)}`,
  );

  if (!data) return { title: "Category" };

  const { category } = data;
  const description = category.description ?? `Shop ${category.name} from approved independent sellers.`;
  const canonical = `/category/${encodeURIComponent(slug)}`;

  return {
    title: category.name,
    description,
    alternates: { canonical },
    openGraph: {
      title: category.name,
      description,
      url: canonical,
      images: category.image ? [{ url: category.image.url }] : undefined,
    },
    twitter: {
      card: category.image ? "summary_large_image" : "summary",
      title: category.name,
      description,
      images: category.image ? [category.image.url] : undefined,
    },
  };
}

export default function CategoryPage({ params }: { params: Params }) {
  // The client view reads the slug from the params promise, so it needs a Suspense boundary.
  return (
    <Suspense fallback={<ListingFallback />}>
      <CategoryView params={params} />
    </Suspense>
  );
}
