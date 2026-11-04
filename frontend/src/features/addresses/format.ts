import type { Address } from "./types";

/** "Near the bridge, Hirmata, Jimma, Oromia" */
export function formatAddress(address: Pick<Address, "details" | "subcity" | "city" | "region">): string {
  return [address.details, address.subcity, address.city, address.region].filter(Boolean).join(", ");
}