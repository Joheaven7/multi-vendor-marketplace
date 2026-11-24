"use client";

import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import type { OrderStatus } from "@/features/orders/types";
import { ACTION_LABEL } from "@/features/seller-orders/labels";
import { toast } from "@/store/toast-store";
import { useAdminUpdateStatus } from "../hooks";
import type { AdminOrderDetail, AdminSellerOrder } from "../types";

const MAX_NOTE = 300;
const MIN_REASON = 3;

const textareaClass =
  "mt-2 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30";

type AdminActionPanelProps = { order: AdminOrderDetail; part: AdminSellerOrder };

/** Lets an admin step in on one seller's part. Only the steps the server allows are offered. */
export function AdminActionPanel({ order, part }: AdminActionPanelProps) {
  const noteId = useId();
  const reasonId = useId();
  const queryClient = useQueryClient();
  const update = useAdminUpdateStatus();

  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [dialog, setDialog] = useState<"DELIVERED" | "CANCELLED" | null>(null);

  const moves = part.nextActions.filter((status) => status !== "CANCELLED" && ACTION_LABEL[status]);
  const canCancel = part.nextActions.includes("CANCELLED");

  const apply = async (status: OrderStatus, text: string) => {
    try {
      await update.mutateAsync({ id: part.id, status, note: text.trim() || undefined });
      setNote("");
      setReason("");
      toast.success("Order updated", `${part.orderNumber}: ${status.toLowerCase()}`);
    } catch (error) {
      toast.error("Could not update the order", error instanceof Error ? error.message : undefined);
      // The order may have changed under the admin: show what it looks like now.
      await queryClient.invalidateQueries({ queryKey: ["admin-orders", "detail", order.id] });
    }
    setDialog(null);
  };

  if (moves.length === 0 && !canCancel) {
    return <p className="text-sm text-muted">No further steps are possible for this part.</p>;
  }

  return (
    <div>
      {moves.length > 0 && (
        <>
          <label htmlFor={noteId} className="text-sm font-medium text-ink">
            Note for the history (optional)
          </label>
          <textarea
            id={noteId}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={MAX_NOTE}
            rows={2}
            className={textareaClass}
            placeholder="Why you are stepping in"
          />
        </>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {moves.map((status, index) => (
          <Button
            key={status}
            variant={index === 0 ? "primary" : "outline"}
            loading={update.isPending && update.variables?.id === part.id && update.variables.status === status}
            disabled={update.isPending}
            onClick={() => (status === "DELIVERED" ? setDialog("DELIVERED") : apply(status, note))}
          >
            {ACTION_LABEL[status]}
          </Button>
        ))}
        {canCancel && (
          <Button variant="danger" disabled={update.isPending} onClick={() => setDialog("CANCELLED")}>
            Cancel this part
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={dialog === "DELIVERED"}
        onClose={() => setDialog(null)}
        onConfirm={() => apply("DELIVERED", note)}
        loading={update.isPending}
        title="Mark this part as delivered?"
        description="This finishes the order for this seller and cannot be undone. Their commission becomes final."
        confirmLabel="Mark as delivered"
      />

      {dialog === "CANCELLED" && (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={`Cancel ${part.orderNumber}?`}
          footer={
            <>
              <Button variant="outline" onClick={() => setDialog(null)} disabled={update.isPending}>
                Keep it
              </Button>
              <Button
                variant="danger"
                loading={update.isPending}
                disabled={reason.trim().length < MIN_REASON}
                onClick={() => apply("CANCELLED", reason)}
              >
                Cancel this part
              </Button>
            </>
          }
        >
          <div className="space-y-4 text-sm">
            <p className="text-ink">
              The items go back into {part.seller.storeName}&apos;s stock and the commission is cancelled. This demo does not
              refund payments automatically.
            </p>
            <div>
              <label htmlFor={reasonId} className="font-medium text-ink">
                Reason (required)
              </label>
              <textarea
                id={reasonId}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={MAX_NOTE}
                rows={3}
                className={textareaClass}
                placeholder="The customer and the seller will see this"
                required
              />
              <p className="mt-1 text-xs text-muted">
                {reason.length}/{MAX_NOTE}
              </p>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}