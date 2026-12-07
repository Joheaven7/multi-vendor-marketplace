import { Router } from "express";
import healthRoutes from "./health.routes";
import authRoutes from "./auth.routes";
import usersRoutes from "./users.routes";
import sellersRoutes from "./sellers.routes";
import sellerAreaRoutes from "./seller.routes";
import adminRoutes from "./admin.routes";
import adminSettingsRoutes from "./admin-settings.routes";
import adminOperationsRoutes from "./admin-operations.routes";
import categoriesRoutes from "./categories.routes";
import brandsRoutes from "./brands.routes";
import uploadsRoutes from "./uploads.routes";
import productsRoutes from "./products.routes";
import productReviewsRoutes from "./product-reviews.routes";
import reviewsRoutes from "./reviews.routes";
import storesRoutes from "./stores.routes";
import homeRoutes from "./home.routes";
import sitemapRoutes from "./sitemap.routes";
import cartRoutes from "./cart.routes";
import addressesRoutes from "./addresses.routes";
import checkoutRoutes from "./checkout.routes";
import ordersRoutes from "./orders.routes";
import sellerOrdersRoutes from "./seller-orders.routes";
import wishlistRoutes from "./wishlist.routes";
import notificationsRoutes from "./notifications.routes";

const router = Router();

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/users", usersRoutes);
router.use("/sellers", sellersRoutes); // apply to become a seller
router.use("/seller", sellerAreaRoutes); // the approved seller's own catalog, inventory, orders, numbers and reviews
router.use("/admin/settings", adminSettingsRoutes); // these admin routers must come before /admin
router.use("/admin", adminOperationsRoutes); // dashboard, orders, order intervention and review moderation
router.use("/admin", adminRoutes);
router.use("/uploads", uploadsRoutes);

// Public storefront (no login needed)
router.use("/categories", categoriesRoutes);
router.use("/brands", brandsRoutes);
router.use("/products", productsRoutes);
router.use("/products", productReviewsRoutes); // /products/:slug/reviews and the customer's own review
router.use("/stores", storesRoutes);
router.use("/home", homeRoutes);
router.use("/sitemap", sitemapRoutes);

// Shopping (customers and sellers)
router.use("/cart", cartRoutes);
router.use("/addresses", addressesRoutes);
router.use("/checkout", checkoutRoutes);
router.use("/orders", ordersRoutes); // the orders a person has placed
router.use("/seller-orders", sellerOrdersRoutes); // cancelling one seller's part of an order
router.use("/wishlist", wishlistRoutes);
router.use("/reviews", reviewsRoutes); // editing and deleting your own review
router.use("/notifications", notificationsRoutes); // everyone's own inbox

export default router;