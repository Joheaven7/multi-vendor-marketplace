"use client";

import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PaymentMethod, PaymentMethodOption, Simulation } from "../types";

type PaymentOptionsProps = {
  options: PaymentMethodOption[];
  method: PaymentMethod;
  onMethodChange: (method: PaymentMethod) => void;
  /** Show the demo "simulate the result" selector. */
  allowSimulation: boolean;
  simulate: Simulation;
  onSimulateChange: (value: Simulation) => void;
};

const SIMULATIONS: { value: Simulation; label: string }[] = [
  { value: "success", label: "The payment succeeds" },
  { value: "failed", label: "The card is declined" },
  { value: "pending", label: "The payment stays pending" },
];

export function PaymentOptions({
  options,
  method,
  onMethodChange,
  allowSimulation,
  simulate,
  onSimulateChange,
}: PaymentOptionsProps) {
  const simulateId = useId();

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Payment method" className="grid gap-3 sm:grid-cols-2">
        {options.map((option) => {
          const selected = option.id === method;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onMethodChange(option.id)}
              className={cn(
                "rounded-lg border p-4 text-left transition-colors",
                selected ? "border-accent bg-accent-soft/50" : "border-line-strong bg-surface hover:border-accent",
              )}
            >
              <span className="block font-medium text-ink">{option.label}</span>
              <span className="mt-1 block text-sm text-muted">{option.description}</span>
            </button>
          );
        })}
      </div>

      {allowSimulation && method === "MOCK_CARD" && (
        <div className="rounded-lg border border-dashed border-line-strong bg-canvas p-4">
          <label htmlFor={simulateId} className="text-sm font-medium text-ink">
            Demo: choose what happens
          </label>
          <p className="mt-1 text-sm text-muted">
            No real money moves. This control only exists so you can see every payment result.
          </p>
          <div className="relative mt-3 max-w-xs">
            <select
              id={simulateId}
              value={simulate}
              onChange={(event) => onSimulateChange(event.target.value as Simulation)}
              className="h-11 w-full appearance-none rounded-md border border-line-strong bg-surface pl-3 pr-9 text-base text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
            >
              {SIMULATIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
          </div>
        </div>
      )}
    </div>
  );
}