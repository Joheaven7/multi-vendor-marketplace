import { Seller } from "../models/Seller";
import { AppError } from "../utils/AppError";
import type { SellerSettingsInput, StoreProfileInput } from "../validators/finance.validator";

async function loadSeller(sellerId: string) {
  const seller = await Seller.findById(sellerId);
  if (!seller) throw AppError.notFound("Store not found");
  return seller;
}

export async function getStoreProfile(sellerId: string) {
  const seller = await loadSeller(sellerId);
  return { id: seller.id, storeName: seller.storeName, slug: seller.slug, description: seller.description ?? "", status: seller.status };
}

/** The slug is deliberately kept when the name changes, so shared store links keep working. */
export async function updateStoreProfile(sellerId: string, input: StoreProfileInput) {
  const seller = await loadSeller(sellerId);
  seller.storeName = input.storeName;
  seller.description = input.description || undefined;
  await seller.save();
  return getStoreProfile(sellerId);
}

export async function getSellerSettings(sellerId: string) {
  const seller = await loadSeller(sellerId);
  return {
    businessName: seller.businessName,
    phone: seller.phone,
    tinNumber: seller.tinNumber ?? "",
    address: {
      region: seller.address.region,
      city: seller.address.city,
      subcity: seller.address.subcity ?? "",
      details: seller.address.details ?? "",
    },
  };
}

export async function updateSellerSettings(sellerId: string, input: SellerSettingsInput) {
  const seller = await loadSeller(sellerId);
  seller.businessName = input.businessName;
  seller.phone = input.phone;
  seller.tinNumber = input.tinNumber;
  seller.address = { region: input.address.region, city: input.address.city, subcity: input.address.subcity, details: input.address.details };
  await seller.save();
  return getSellerSettings(sellerId);
}