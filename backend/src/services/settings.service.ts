import { Settings } from "../models/Settings";

export const SETTINGS_KEY = "marketplace";

export const DEFAULT_SETTINGS = {
  deliveryFee: 150,
  commissionRatePercent: 10,
} as const;

export type MarketplaceSettings = { deliveryFee: number; commissionRatePercent: number };

const toSettings = (doc: { deliveryFee: number; commissionRatePercent: number }): MarketplaceSettings => ({
  deliveryFee: doc.deliveryFee,
  commissionRatePercent: doc.commissionRatePercent,
});

/** Returns the marketplace settings, creating them with the defaults the first time. */
export async function getSettings(attempt = 0): Promise<MarketplaceSettings> {
  try {
    const doc = await Settings.findOneAndUpdate(
      { key: SETTINGS_KEY },
      { $setOnInsert: { ...DEFAULT_SETTINGS } },
      { upsert: true, returnDocument: "after" },
    );
    if (!doc) throw new Error("Settings could not be loaded");

    return toSettings(doc);
  } catch (error) {
    // Two requests created the document at the same moment. The second one finds it on retry.
    if ((error as { code?: number }).code === 11000 && attempt < 2) return getSettings(attempt + 1);
    throw error;
  }
}

export async function updateSettings(input: MarketplaceSettings, attempt = 0): Promise<MarketplaceSettings> {
  try {
    const doc = await Settings.findOneAndUpdate(
      { key: SETTINGS_KEY },
      { $set: input },
      { upsert: true, returnDocument: "after", runValidators: true },
    );
    if (!doc) throw new Error("Settings could not be saved");

    return toSettings(doc);
  } catch (error) {
    if ((error as { code?: number }).code === 11000 && attempt < 2) return updateSettings(input, attempt + 1);
    throw error;
  }
}