import { Suspense } from "react";
import type { Metadata } from "next";
import { ProductView } from "@/features/storefront/components/product-view";
import { ProductPageSkeleton } from "@/features/storefront/components/product-skeleton";
import type { ProductDetail } from "@/features/storefront/detail-types";
import { serverGet } from "@/lib/server-api";
import { siteConfig } from "@/lib/site";

type Params = Promise<{ slug: string }>;

async function fetchProduct(slug: string) {
  const data = await serverGet<{ product: ProductDetail }>(`/products/${encodeURIComponent(slug)}`);
  return data?.product ?? null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const product = await fetchProduct(slug);

  if (!product) return { title: "Product" };

  const description = product.description.replace(/\s+/g, " ").slice(0, 160);
  const canonical = `/product/${encodeURIComponent(slug)}`;
  const primaryImage = product.images[0]?.url;

  return {
    title: product.name,
    description,
    alternates: { canonical },
    openGraph: {
      title: product.name,
      description,
      url: canonical,
      images: primaryImage ? [{ url: primaryImage }] : undefined,
    },
    twitter: {
      card: primaryImage ? "summary_large_image" : "summary",
      title: product.name,
      description,
      images: primaryImage ? [primaryImage] : undefined,
    },
  };
}

async function ProductJsonLd({ params }: { params: Params }) {
  const { slug } = await params;
  const product = await fetchProduct(slug);
  if (!product) return null;

  const inStock = product.variants.some((v) => v.inStock);
  const prices = product.variants.map((v) => v.finalPrice);
  const lowPrice = prices.length > 0 ? Math.min(...prices) : product.minFinalPrice;
  const highPrice = prices.length > 0 ? Math.max(...prices) : product.minFinalPrice;
  const url = `${siteConfig.url}/product/${encodeURIComponent(product.slug)}`;

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description.replace(/\s+/g, " ").slice(0, 500),
    image: product.images.map((img) => img.url),
    url,
    ...(product.brand ? { brand: { "@type": "Brand", name: product.brand.name } } : {}),
    offers:
      highPrice > lowPrice
        ? {
            "@type": "AggregateOffer",
            priceCurrency: "ETB",
            lowPrice,
            highPrice,
            offerCount: product.variants.length,
            availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
            url,
          }
        : {
            "@type": "Offer",
            priceCurrency: "ETB",
            price: lowPrice,
            availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
            url,
          },
    ...(product.ratingCount > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(product.ratingAverage.toFixed(1)),
            reviewCount: product.ratingCount,
          },
        }
      : {}),
  };

  return (
    <script
      type="application/ld+json"
      // Safe: serialized JSON with `<` escaped to prevent script tag breakout.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
    />
  );
}

export default function ProductPage({ params }: { params: Params }) {
  // The client view reads the slug from the params promise, so it needs a Suspense boundary.
  return (
    <Suspense fallback={<ProductPageSkeleton />}>
      <ProductJsonLd params={params} />
      <ProductView params={params} />
    </Suspense>
  );
}
