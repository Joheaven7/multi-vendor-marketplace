import Link from "next/link";
import { cn } from "@/lib/utils";
import { siteConfig } from "@/lib/site";

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link
      href={href}
      className={cn("font-display text-base uppercase tracking-[0.14em] text-ink sm:text-xl sm:tracking-[0.2em]", className)}
    >
      {siteConfig.name}
    </Link>
  );
}