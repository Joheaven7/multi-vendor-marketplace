import type { HydratedDocument } from "mongoose";
import { User, type IUser, type Role, type UserStatus } from "../models/User";
import { AppError } from "../utils/AppError";
import { buildPaginationMeta, escapeRegex, getSkip } from "../utils/pagination";
import type { AdminUserListQuery } from "../validators/admin-user.validator";

export type AdminUserDTO = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: Role;
  status: UserStatus;
  lastLoginAt?: Date;
  createdAt: Date;
};

function toAdminUserDTO(user: HydratedDocument<IUser>): AdminUserDTO {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    status: user.status,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

export async function listUsers(query: AdminUserListQuery) {
  const { page, limit, role, status, search } = query;

  const filter: Record<string, unknown> = {};
  if (role) filter.role = role;
  if (status) filter.status = status;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ name: pattern }, { email: pattern }];
  }

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1, _id: -1 }).skip(getSkip(page, limit)).limit(limit),
    User.countDocuments(filter),
  ]);

  return {
    items: users.map(toAdminUserDTO),
    pagination: buildPaginationMeta(page, limit, total),
  };
}

/**
 * Suspends a customer or seller and revokes all active refresh sessions so they are signed out
 * everywhere. Admins cannot suspend themselves or other admins.
 */
export async function suspendUser(userId: string, adminId: string): Promise<AdminUserDTO> {
  if (userId === adminId) {
    throw AppError.forbidden("You cannot suspend your own account");
  }

  const user = await User.findById(userId).select("+sessions");
  if (!user) throw AppError.notFound("User not found");
  if (user.role === "ADMIN") {
    throw AppError.forbidden("Admin accounts cannot be suspended");
  }
  if (user.status === "SUSPENDED") {
    throw new AppError(409, "INVALID_TRANSITION", "This user is already suspended");
  }

  user.status = "SUSPENDED";
  user.sessions = [];
  await user.save();

  return toAdminUserDTO(user);
}

/** Restores a suspended customer or seller account so they can sign in again. */
export async function reactivateUser(userId: string): Promise<AdminUserDTO> {
  const user = await User.findById(userId);
  if (!user) throw AppError.notFound("User not found");
  if (user.status === "ACTIVE") {
    throw new AppError(409, "INVALID_TRANSITION", "This user is already active");
  }

  user.status = "ACTIVE";
  await user.save();

  return toAdminUserDTO(user);
}
