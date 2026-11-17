"use client";

import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { OrderStatus } from "@/features/orders/types";
import { toast } from "@/store/toast-store";
import { sellerOrderKeys, useUpdateOrderStatus } from "../hooks";
import { ACTION_LABEL } from "../labels";
import type { SellerOrderDetail } from "../types";

const MAX_NOTE = 300;

/** What to say when there is nothing left for the seller to do. */
function finishedMessage(order: SellerOrderDetail): string {
  if (order.status === "DELIVERED") return "This order was delivered. Your earnings are final.";
  if (order.status === "CANCELLED") return "The customer cancelled this order. The items went back into your stock.";
  return "There is nothing to do for this order.";
}

export function OrderActionPanel({ order }: { order: SellerOrderDetail }) {
  const noteId = useId();
  const queryClient = useQueryClient();
  const update = useUpdateOrderStatus();
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState<OrderStatus | null>(null);

  const actions = order.nextActions.filter((status) => ACTION_LABEL[status]);

  const apply = async (status: OrderStatus) => {
    try {
      await update.mutateAsync({ id: order.id, status, note: note.trim() || undefined });
      setNote("");
      toast.success("Order updated", ACTION_LABEL[status]);
    } catch (error) {
      toast.error("Could not update the order", error instanceof Error ? error.message : undefined);
      // The customer may have just cancelled it: show what the order looks like now.
      await queryClient.invalidateQueries({ queryKey: sellerOrderKeys.detail(order.id) });
    }
    setConfirming(null);
  };

  // Delivering finishes the order for good, so it asks first.
  const choose = (status: OrderStatus) => (status === "DELIVERED" ? setConfirming(status) : apply(status));

  return (
    <section aria-label="Order actions" className="rounded-lg border border-line bg-surface p-6 shadow-soft">
      <h2 className="font-display text-lg text-ink">Next step</h2>

      {actions.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{finishedMessage(order)}</p>
      ) : (
        <>
          <div className="mt-4">
            <label htmlFor={noteId} className="text-sm font-medium text-ink">
              Message for the customer (optional)
            </label>
            <textarea
              id={noteId}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={MAX_NOTE}
              rows={3}
              placeholder="For example: handed to the courier, call 0911…"
              className="mt-2 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
            />
            <p className="mt-1 text-xs text-muted">
              The customer sees this in their order tracking. {note.length}/{MAX_NOTE}
            </p>
          </div>

          <div className="mt-4 flex flex-col gap-2">
            {actions.map((status, index) => (
              <Button
                key={status}
                size="lg"
                variant={index === 0 ? "primary" : "outline"}
                loading={update.isPending && update.variables?.status === status}
                disabled={update.isPending}
                onClick={() => choose(status)}
              >
                {ACTION_LABEL[status]}
              </Button>
            ))}
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        onConfirm={() => (confirming ? apply(confirming) : undefined)}
        loading={update.isPending}
        title="Mark this order as delivered?"
        description="This finishes the order and cannot be undone. Your commission for it becomes final."
        confirmLabel="Mark as delivered"
      />
    </section>
  );
}