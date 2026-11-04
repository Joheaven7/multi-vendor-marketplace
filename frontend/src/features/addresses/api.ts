import { api } from "@/lib/api-client";
import type { Address, AddressInput } from "./types";

type One = { address: Address };

export const addressesApi = {
  list: () => api.get<{ addresses: Address[] }>("/addresses"),
  create: (input: AddressInput) => api.post<One>("/addresses", input),
  update: (id: string, input: AddressInput) => api.put<One>(`/addresses/${id}`, input),
  setDefault: (id: string) => api.patch<One>(`/addresses/${id}/default`),
  remove: (id: string) => api.delete<{ message: string }>(`/addresses/${id}`),
};