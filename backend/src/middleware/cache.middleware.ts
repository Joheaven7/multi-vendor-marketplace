import type { RequestHandler } from "express";

/**
 * Sets a short public cache policy on anonymous catalogue responses so browsers and CDNs can reuse
 * them briefly while keeping inventory and pricing reasonably fresh.
 */
export const cachePublic =
  (maxAgeSeconds = 60, staleWhileRevalidateSeconds = 300): RequestHandler =>
  (req, res, next) => {
    if (req.method === "GET" || req.method === "HEAD") {
      res.setHeader(
        "Cache-Control",
        `public, max-age=${maxAgeSeconds}, stale-while-revalidate=${staleWhileRevalidateSeconds}`,
      );
    }
    next();
  };
