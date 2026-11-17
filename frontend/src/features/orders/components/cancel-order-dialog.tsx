"use client";

import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { formatPrice } from "@/lib/utils";
import { toast } from "@/store/toast-store";
import { orderKeys, useCancelSellerOrder } from "../hooks";
import type { CustomerOrder, CustomerSellerOrder } from "../types";

type CancelOrderDialogProps = {
  order: CustomerOrder;
  sellerOrder: CustomerSellerOrder;
  onClose: () => void;
};

const MAX_REASON = 300;

export function CancelOrderDialog({ order, sellerOrder, onClose }: CancelOrderDialogProps) {
  const reasonId = useId();
  const queryClient = useQueryClient();
  const cancel = useCancelSellerOrder();
  const [reason, setReason] = useState("");

  const confirm = async () => {
    try {
      await cancel.mutateAsync({ sellerOrderId: sellerOrder.id, reason: reason.trim() || undefined });
      toast.success("Items cancelled", `${sellerOrder.store.name}, order ${sellerOrder.orderNumber}`);
      onClose();
    } catch (error) {
      toast.error("Could not cancel", error instanceof Error ? error.message : undefined);
      // The seller may have just started preparing it: show what the order looks like now.
      await queryClient.invalidateQueries({ queryKey: orderKeys.detail(order.id) });
      onClose();
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Cancel these items?"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={cancel.isPending}>
            Keep my order
          </Button>
          <Button variant="danger" loading={cancel.isPending} onClick={confirm}>
            Cancel items
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-ink">
          You are cancelling your items from <strong>{sellerOrder.store.name}</strong> ({sellerOrder.orderNumber},{" "}
          {formatPrice(sellerOrder.total)}).
        </p>
        {order.sellerOrders.length > 1 && (
          <p className="text-muted">Items from the other sellers in this order are not affected.</p>
        )}

        <div>
          <label htmlFor={reasonId} className="font-medium text-ink">
            Reason (optional)
          </label>
          <textarea
            id={reasonId}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={MAX_REASON}
            rows={3}
            className="mt-2 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
            placeholder="Tell the seller why, if you like"
          />
          <p className="mt-1 text-xs text-muted">
            {reason.length}/{MAX_REASON}
          </p>
        </div>
      </div>
    </Modal>
  );
}