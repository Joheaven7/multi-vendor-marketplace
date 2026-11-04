export type Address = {
  id: string;
  label?: string;
  fullName: string;
  phone: string;
  region: string;
  city: string;
  subcity?: string;
  details?: string;
  isDefault: boolean;
};

export type AddressInput = {
  label?: string;
  fullName: string;
  phone: string;
  region: string;
  city: string;
  subcity?: string;
  details?: string;
  isDefault?: boolean;
};