import { cn } from "@/lib/utils";
import { formatDateTime } from "../format";
import type { OrderStatus, TimelineEntry } from "../types";

const HAPPY_PATH: OrderStatus[] = ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"];

const TITLES: Record<OrderStatus, string> = {
  PENDING: "Order placed",
  CONFIRMED: "Confirmed",
  PROCESSING: "Being prepared",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  FAILED: "Payment failed",
};

type Viewer = "customer" | "seller" | "admin";

/** Who did it, as the person looking at the timeline would say it. */
const ACTORS: Record<Viewer, Partial<Record<TimelineEntry["actor"], string>>> = {
  customer: { CUSTOMER: "by you", SELLER: "by the seller", ADMIN: "by the marketplace team" },
  seller: { CUSTOMER: "by the customer", SELLER: "by you", ADMIN: "by the marketplace team" },
  admin: { CUSTOMER: "by the customer", SELLER: "by the seller", ADMIN: "by an admin" },
};

type StepProps = {
  title: string;
  tone: "done" | "bad" | "upcoming";
  detail?: string;
  note?: string;
  last: boolean;
};

function Step({ title, tone, detail, note, last }: StepProps) {
  return (
    <li className="flex gap-3">
      <div className="flex flex-col items-center" aria-hidden>
        <span
          className={cn(
            "mt-1 size-3 shrink-0 rounded-full",
            tone === "done" && "bg-success",
            tone === "bad" && "bg-danger",
            tone === "upcoming" && "border border-line-strong bg-surface",
          )}
        />
        {!last && <span className="mt-1 w-px flex-1 bg-line" />}
      </div>

      <div className={cn("min-w-0 pb-5", last && "pb-0")}>
        <p className={cn("text-sm font-medium", tone === "upcoming" ? "text-subtle" : "text-ink")}>{title}</p>
        {detail && <p className="text-xs text-muted">{detail}</p>}
        {note && <p className="mt-1 rounded-md bg-canvas px-3 py-2 text-sm text-ink">“{note}”</p>}
      </div>
    </li>
  );
}

type OrderTimelineProps = {
  timeline: TimelineEntry[];
  status: OrderStatus;
  /** Whose point of view the actors are described from. */
  viewer?: Viewer;
};

/**
 * The history of one seller's part of an order: what has happened (with who and when, and any
 * note) followed by the steps that are still to come.
 */
export function OrderTimeline({ timeline, status, viewer = "customer" }: OrderTimelineProps) {
  const position = HAPPY_PATH.indexOf(status);
  const upcoming = position >= 0 ? HAPPY_PATH.slice(position + 1) : [];

  return (
    <ol aria-label="Order timeline">
      {timeline.map((entry, index) => {
        const actor = ACTORS[viewer][entry.actor];
        const name = viewer === "admin" ? entry.byName : undefined;
        const detail = [formatDateTime(entry.at), actor, name].filter(Boolean).join(" · ");

        return (
          <Step
            key={`${entry.status}-${index}`}
            title={TITLES[entry.status]}
            tone={entry.status === "CANCELLED" || entry.status === "FAILED" ? "bad" : "done"}
            detail={detail}
            note={entry.note && entry.actor !== "SYSTEM" ? entry.note : undefined}
            last={index === timeline.length - 1 && upcoming.length === 0}
          />
        );
      })}
      {upcoming.map((next, index) => (
        <Step key={next} title={TITLES[next]} tone="upcoming" last={index === upcoming.length - 1} />
      ))}
    </ol>
  );
}