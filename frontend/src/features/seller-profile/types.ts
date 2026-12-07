export type StoreProfile = {
  id: string;
  storeName: string;
  slug: string;
  description: string;
  status: string;
};

export type SellerSettings = {
  businessName: string;
  phone: string;
  tinNumber: string;
  address: { region: string; city: string; subcity: string; details: string };
};