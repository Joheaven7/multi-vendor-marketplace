# Marketplace Engineering & Architecture Write-Up

This document captures the system architecture, transactional order/payment engine, commission model, and key engineering trade-offs behind the Multi-Vendor E-Commerce Marketplace.

---

## 1. System Architecture

The frontend and backend communicate through Next.js's server-side `/api/:path*` rewrite proxy (`frontend/next.config.ts`) so HttpOnly authentication cookies stay first-party on the storefront origin while Express handles business logic, validation, and transactional writes against a MongoDB replica set.

```mermaid
flowchart LR
  Browser["Browser (Next.js App Router + React Query)"]
  NextProxy["Next.js Server (SSR SEO / BFF Proxy /api/*)"]
  Express["Express API (Zod + Auth + Rate Limit + Compression)"]
  Services["Domain Services & Transaction Engine"]
  Mongo["MongoDB Atlas Replica Set"]
  Cloudinary["Cloudinary Media Storage"]
  Provider["PaymentProvider (Pluggable Adapter)"]

  Browser -->|"Pages & Client API calls (/api/*)"| NextProxy
  NextProxy -->|"SSR Public Catalog Queries"| Express
  NextProxy -->|"Rewritten /api/* with Cookies"| Express
  Express --> Services
  Services -->|"ACID Transactions (runInTransaction)"| Mongo
  Services -->|"Signed Upload / Assets"| Cloudinary
  Services -->|"External Charge (outside DB tx)"| Provider
```

---

## 2. Two-Transaction Reserve-Then-Charge Checkout Engine

A naive e-commerce checkout either decrements stock before payment without recovery or holds a database transaction open across an external payment HTTP call (causing long lock contention or orphan charges). Instead, checkout uses a **two-transaction reserve-then-charge** flow in `backend/src/services/orders/order.service.ts`:

```mermaid
sequenceDiagram
  autonumber
  actor Buyer
  participant API as "checkout.service / order.service"
  participant DB as "MongoDB (runInTransaction)"
  participant PSP as "PaymentProvider.charge()"
  participant Cron as "orders:release (15m cron)"

  Buyer->>API: POST /api/checkout/pay (Idempotency-Key + addressId)
  API->>DB: claimPayment (unique {user, idempotencyKey} + requestFingerprint)
  API->>DB: Tx 1: Atomic conditional stock decrement ($gte qty) + Create Order & SellerOrders (PENDING) + Commissions (PENDING) + Clear Cart
  alt Cash on Delivery or Insufficient Stock
    DB-->>Buyer: COD PENDING created (or 409 out-of-stock rollback)
  else Online Card / Payment Provider
    API->>PSP: Charge outside any open DB transaction
    alt Charge SUCCEEDED
      API->>DB: Tx 2: Payment -> SUCCESSFUL, SellerOrders -> CONFIRMED
      DB-->>Buyer: Order confirmed receipt
    else Charge FAILED
      API->>DB: Tx 2: Payment -> FAILED, SellerOrders -> FAILED, Release Stock & Cancel Commissions
      DB-->>Buyer: 402 Payment failed (stock restored immediately)
    else Process crashed / Provider stays PENDING
      Cron->>DB: releaseStaleReservations(30 min): Transition abandoned PENDING -> CANCELLED, restore stock
    end
  end
```

### Why this solves overselling cleanly
1. **No read-then-write races:** Stock reservation does not read `product.stock` in JavaScript and then write `product.stock - qty`. It executes an atomic conditional update matching `stock >= qty` inside MongoDB's transaction (`session`), failing atomically with an error and rolling back every prior line item if even one variant is short.
2. **Idempotent retries:** `Payment` enforces a compound unique index `{ user: 1, idempotencyKey: 1 }` (`backend/src/models/Payment.ts`) paired with a `requestFingerprint` hash. Retrying a timed-out `Pay` click returns the existing payment/order outcome instead of double-charging or reserving stock twice, while reusing the same key with a modified payload is rejected.
3. **Crash safety:** If the Node process crashes between `PaymentProvider.charge()` and Tx 2, `npm run orders:release` sweeps `PENDING` reservations older than 30 minutes and restores stock back to the catalog.

---

## 3. Multi-Seller Order Splitting & Fulfillment State Machine

Because a customer's cart can span items from multiple independent vendors, a single customer `Order` creates one `SellerOrder` (e.g. `10042-A`, `10042-B`) and one `Commission` record **per seller**. Each seller manages their fulfillment lifecycle independently.

```mermaid
stateDiagram-v2
  [*] --> PENDING: "placeOrder (stock reserved)"
  PENDING --> CONFIRMED: "SYSTEM (payment succeeded) or SELLER (COD accepted)"
  PENDING --> FAILED: "SYSTEM (payment failed) -> restores stock"
  PENDING --> CANCELLED: "CUSTOMER, ADMIN, or releaseStaleReservations -> restores stock"
  CONFIRMED --> PROCESSING: "SELLER starts preparing"
  CONFIRMED --> CANCELLED: "CUSTOMER or ADMIN -> restores stock"
  PROCESSING --> SHIPPED: "SELLER ships package"
  SHIPPED --> DELIVERED: "SELLER marks delivered -> Commission becomes EARNED"
  FAILED --> [*]
  CANCELLED --> [*]
  DELIVERED --> [*]
```

Every transition is guarded by `canActorTransition(actor, from, to)` in `backend/src/services/orders/order-state-machine.ts`:
- **Customers** can cancel only while `PENDING` or `CONFIRMED` (before `PROCESSING`).
- **Sellers** advance `PENDING -> CONFIRMED -> PROCESSING -> SHIPPED -> DELIVERED` exclusively on their own sub-orders.
- **Admins** can intervene along valid edges (for example cancelling a stuck `CONFIRMED` sub-order with a mandatory reason, atomically restoring stock and cancelling its `Commission`, and notifying both customer and seller).

---

## 4. Commission Calculation & Whole-ETB Accounting

All monetary amounts in Mongoose schemas (`wholeEtb` in `backend/src/models/money.ts`) are stored as non-negative whole integers (ETB), eliminating floating-point drift across subtotals, delivery fees, commissions, and payouts.

- Commission is computed solely in `calculateCommission(orderAmount, ratePercent)` (`backend/src/services/commission.service.ts`) using **integer basis points** (`ratePercent * 100`, capped `[0, 50]`):
  $$\text{commissionAmount} = \text{round}\left(\frac{\text{orderAmount} \times \text{basisPoints}}{10{,}000}\right), \quad \text{sellerEarnings} = \text{orderAmount} - \text{commissionAmount}$$
- `commissionAmount + sellerEarnings === orderAmount` always holds exactly.
- Commission applies strictly to the items subtotal; each seller's `deliveryFee` passes 100% to that seller (`ICommission.deliveryFee`).
- Platform revenue (`Commission.status`) starts `PENDING` on checkout, flips to `EARNED` (`earnedAt`) only upon `DELIVERED`, or flips to `CANCELLED` on `FAILED`/`CANCELLED` sub-orders.

---

## 5. Key Architectural Decisions

| Area | Decision | Alternative Considered | Rationale |
| --- | --- | --- | --- |
| **Checkout Consistency** | Reserve-then-charge across two MongoDB transactions with atomic `$gte` stock check | Holding one DB transaction open across the payment gateway call | Prevents long-lived document locks under slow/failing third-party payment APIs while guaranteeing zero overselling and automatic cleanup via `orders:release` |
| **Idempotency** | Unique compound index `{ user: 1, idempotencyKey: 1 }` on `Payment` with `requestFingerprint` | In-memory / Redis-only request lock | Survives server restarts, enforces per-customer uniqueness at the storage engine level, and detects mismatched replay payloads |
| **Order Modeling** | Parent `Order` + per-vendor `SellerOrder` (`...-A`, `...-B`) + 1:1 `Commission` | Single monolithic order document or embedded sub-order array | Lets sellers paginate, filter, ship, and earn independently while giving customers one unified receipt and independent per-parcel status timelines |
| **Currency & Rounding** | Whole-integer ETB fields + integer basis-point commission math | Floating-point (`Number`) currency in cents or decimals | Guarantees deterministic rounding where `commissionAmount + sellerEarnings === orderAmount` without IEEE-754 drift |
| **Auth & Cookies** | Next.js `/api/:path*` server rewrite proxy forwarding HttpOnly cookies to Express + `AuthSession` array on `User` | Direct cross-origin CORS cookie calls from browser to API domain | Keeps cookies strictly first-party (`SameSite` reliable across browsers) and enables instant per-user refresh-token revocation (such as Admin user suspension) |
| **Payment Providers** | Strategy interface (`PaymentProvider`) with `getPaymentProvider()` + `isSimulationAllowed()` guard | Hardcoded Stripe/Telebirr logic inside checkout service | Allows swapping in Telebirr or Chapa cleanly in `payments/index.ts` without touching order transactions, while automatically disabling simulation flags in production |
| **Frontend Caching & SEO** | Hybrid App Router SSR metadata/canonical/JSON-LD + cached public API endpoints (`Cache-Control: public, max-age=60, stale-while-revalidate=300`) + TanStack Query client mutations | Pure SPA or caching personalized routes in edge cache | Public catalog pages stay fast and crawlable (`sitemap.xml` fed from `/api/sitemap`) while cart, checkout, and dashboards remain unindexed and strictly dynamic |
