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
import storesRoutes from "./stores.routes";
import homeRoutes from "./home.routes";
import cartRoutes from "./cart.routes";
import addressesRoutes from "./addresses.routes";
import checkoutRoutes from "./checkout.routes";
import ordersRoutes from "./orders.routes";
import sellerOrdersRoutes from "./seller-orders.routes";
import wishlistRoutes from "./wishlist.routes";

const router = Router();

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/users", usersRoutes);
router.use("/sellers", sellersRoutes); // apply to become a seller
router.use("/seller", sellerAreaRoutes); // the approved seller's own catalog, inventory, orders and numbers
router.use("/admin/settings", adminSettingsRoutes); // these admin routers must come before /admin
router.use("/admin", adminOperationsRoutes); // dashboard, orders and order intervention
router.use("/admin", adminRoutes);
router.use("/uploads", uploadsRoutes);

// Public storefront (no login needed)
router.use("/categories", categoriesRoutes);
router.use("/brands", brandsRoutes);
router.use("/products", productsRoutes);
router.use("/stores", storesRoutes);
router.use("/home", homeRoutes);

// Shopping (customers and sellers)
router.use("/cart", cartRoutes);
router.use("/addresses", addressesRoutes);
router.use("/checkout", checkoutRoutes);
router.use("/orders", ordersRoutes); // the orders a person has placed
router.use("/seller-orders", sellerOrdersRoutes); // cancelling one seller's part of an order
router.use("/wishlist", wishlistRoutes);

export default router;