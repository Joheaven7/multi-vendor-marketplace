export const siteConfig = {
  name: "Marketplace",
  tagline: "Curated goods from independent sellers",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
} as const;

export const publicNav = [
  { label: "Shop", href: "/shop" },
  { label: "New in", href: "/shop?sort=newest" },
  { label: "Sale", href: "/shop?discount=true" },
] as const;
