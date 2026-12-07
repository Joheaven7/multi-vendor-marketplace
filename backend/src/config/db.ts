import dns from "node:dns";
import mongoose from "mongoose";
import { env } from "./env";
import { logger } from "../utils/logger";

export async function connectDB(): Promise<void> {
  mongoose.set("strictQuery", true);
  try {
    await mongoose.connect(env.MONGODB_URI);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    const isSrvLookupIssue =
      env.MONGODB_URI.startsWith("mongodb+srv://") &&
      (code === "EREFUSED" || code === "ETIMEOUT" || code === "ESERVFAIL");
    if (!isSrvLookupIssue) throw error;

    // Some local/ISP resolvers block SRV lookups required by mongodb+srv:// URIs.
    logger.warn({ code }, "Default DNS refused SRV lookup; retrying with public DNS");
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
    await mongoose.connect(env.MONGODB_URI);
  }
  logger.info(`MongoDB connected: ${mongoose.connection.name}`);
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
  logger.info("MongoDB disconnected");
}
