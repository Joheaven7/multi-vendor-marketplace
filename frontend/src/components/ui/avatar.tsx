import { cn, getInitials } from "@/lib/utils";

const sizes = {
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-base",
} as const;

type AvatarProps = {
  name: string;
  src?: string | null;
  size?: keyof typeof sizes;
  decorative?: boolean;
  className?: string;
};

export function Avatar({ name, src, size = "md", decorative = false, className }: AvatarProps) {
  return (
    <span
      aria-hidden={decorative || undefined}
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft font-medium text-accent-hover",
        sizes[size],
        className,
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={decorative ? "" : name} className="size-full object-cover" />
      ) : (
        <>
          <span aria-hidden="true" data-initials={getInitials(name)} className="before:content-[attr(data-initials)]" />
          {!decorative && <span className="sr-only">{name}</span>}
        </>
      )}
    </span>
  );
}