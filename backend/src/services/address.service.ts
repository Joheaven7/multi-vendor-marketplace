import type { HydratedDocument } from "mongoose";
import { MAX_ADDRESSES } from "../constants/limits";
import { Address, type IAddress } from "../models/Address";
import type { AddressInput } from "../validators/address.validator";
import { AppError } from "../utils/AppError";
import { runInTransaction } from "../utils/transaction";

export type AddressDTO = {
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

function toDTO(address: HydratedDocument<IAddress>): AddressDTO {
  return {
    id: address.id,
    label: address.label,
    fullName: address.fullName,
    phone: address.phone,
    region: address.region,
    city: address.city,
    subcity: address.subcity,
    details: address.details,
    isDefault: address.isDefault,
  };
}

/** Empty strings become "not set". */
const fields = (input: AddressInput) => ({
  label: input.label || undefined,
  fullName: input.fullName,
  phone: input.phone,
  region: input.region,
  city: input.city,
  subcity: input.subcity || undefined,
  details: input.details || undefined,
});

/**
 * Every query below is scoped to `userId`, which always comes from the session.
 * Another customer's address id is simply "not found".
 */

export async function listAddresses(userId: string): Promise<AddressDTO[]> {
  const addresses = await Address.find({ user: userId }).sort({ isDefault: -1, createdAt: -1 });
  return addresses.map(toDTO);
}

export async function getOwnedAddress(userId: string, addressId: string) {
  const address = await Address.findOne({ _id: addressId, user: userId });
  if (!address) throw AppError.notFound("Address not found");
  return address;
}

export async function createAddress(userId: string, input: AddressInput): Promise<AddressDTO> {
  return runInTransaction(async (session) => {
    const count = await Address.countDocuments({ user: userId }).session(session);
    if (count >= MAX_ADDRESSES) {
      throw new AppError(409, "ADDRESS_LIMIT", `You can save up to ${MAX_ADDRESSES} addresses`);
    }

    // The first address is always the default.
    const makeDefault = count === 0 || input.isDefault === true;
    if (makeDefault) {
      await Address.updateMany({ user: userId, isDefault: true }, { isDefault: false }, { session });
    }

    const [address] = await Address.create(
      [{ user: userId, ...fields(input), isDefault: makeDefault }],
      { session },
    );
    return toDTO(address);
  });
}

export async function updateAddress(
  userId: string,
  addressId: string,
  input: AddressInput,
): Promise<AddressDTO> {
  return runInTransaction(async (session) => {
    const address = await Address.findOne({ _id: addressId, user: userId }).session(session);
    if (!address) throw AppError.notFound("Address not found");

    address.set(fields(input));

    // A default address stays the default until another one takes over.
    if (input.isDefault === true && !address.isDefault) {
      await Address.updateMany({ user: userId, isDefault: true }, { isDefault: false }, { session });
      address.isDefault = true;
    }

    await address.save({ session });
    return toDTO(address);
  });
}

export async function setDefaultAddress(userId: string, addressId: string): Promise<AddressDTO> {
  return runInTransaction(async (session) => {
    const address = await Address.findOne({ _id: addressId, user: userId }).session(session);
    if (!address) throw AppError.notFound("Address not found");

    if (!address.isDefault) {
      await Address.updateMany({ user: userId, isDefault: true }, { isDefault: false }, { session });
      address.isDefault = true;
      await address.save({ session });
    }
    return toDTO(address);
  });
}

export async function deleteAddress(userId: string, addressId: string): Promise<void> {
  await runInTransaction(async (session) => {
    const deleted = await Address.findOneAndDelete({ _id: addressId, user: userId }, { session });
    if (!deleted) throw AppError.notFound("Address not found");

    // Deleting the default promotes the newest remaining address.
    if (deleted.isDefault) {
      const next = await Address.findOne({ user: userId }).sort({ createdAt: -1 }).session(session);
      if (next) {
        next.isDefault = true;
        await next.save({ session });
      }
    }
  });
}