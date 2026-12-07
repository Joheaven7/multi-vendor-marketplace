# Multi-Vendor E-Commerce Marketplace

A full-stack multi-vendor marketplace platform with independent seller storefronts, a single cart that splits automatically into per-seller sub-orders at checkout, transactional stock reservation, server-side commission accounting, role-based dashboards (Customer, Seller, Admin), and an end-to-end Playwright + axe-core verification suite.

> **Deep dive:** See [docs/portfolio-writeup.md](docs/portfolio-writeup.md) for system architecture diagrams, the reserve-then-charge payment engine sequence, order state machine rules, and key engineering trade-offs.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Backend API** | Node.js, Express, TypeScript, Mongoose (MongoDB replica set / Atlas transactions), Zod, JWT + rotating refresh sessions, Pino, `compression`, Helmet, Express Rate Limit |
| **Frontend Web** | Next.js `16.4.3` (App Router, Cache Components), React, TypeScript, Tailwind CSS v4, TanStack Query, React Hook Form + Zod, Framer Motion, `lucide-react` |
| **Media & Infra** | Cloudinary (signed product/store image uploads), Next.js `/api/*` rewrite proxy to Express |
| **Testing & QA** | Vitest + Supertest (`backend/src/tests/`), Playwright + `@axe-core/playwright` (`frontend/e2e/`), WCAG 2.2 contrast token audit script |

---

## Key Features

- **Customer Storefront & Account (`/shop`, `/search`, `/product/[slug]`, `/store/[slug]`, `/cart`, `/checkout`, `/dashboard`)**:
  - Faceted catalog search, sorting, category/brand filters, SSR product pages with Open Graph / Twitter metadata, JSON-LD `Product` schema, `sitemap.xml`, and `robots.txt`.
  - Multi-seller shopping cart grouped by vendor with independent delivery fee calculation and persisted saved addresses.
  - Idempotent checkout supporting Cash on Delivery and pluggable online providers (`PaymentProvider`, defaulting to a simulated card provider in non-production environments), order timeline tracking, customer cancellation before preparation, wishlist, notifications, and verified product reviews.
- **Seller Portal (`/become-seller`, `/seller/*`)**:
  - Storefront onboarding application, store branding/settings, catalog CRUD with variant pricing/SKUs and per-product low-stock thresholds, seller order fulfillment (`PENDING -> CONFIRMED -> PROCESSING -> SHIPPED -> DELIVERED`), commission & net earnings analytics, and review management.
- **Admin Console (`/admin/*`)**:
  - Marketplace KPI dashboard (revenue, commissions earned, GMV, order & user counts), seller application review (`APPROVE` / `REJECT` / `SUSPEND`), category & brand taxonomy management, order intervention (cancel with mandatory reason + stock/commission rollback), and customer/seller account management (`/admin/users`) with immediate refresh-session revocation on suspend.
- **Accessibility & Motion**:
  - WCAG 2.2 AA checked tokens (`node scripts/contrast-check.mjs`), keyboard-accessible modals/drawers/dropdowns, skip links, focusable `FormErrorSummary` alerts, `MotionProvider` respecting `prefers-reduced-motion`, 44px mobile touch targets, and automated `@axe-core/playwright` smoke tests.

---

## Repository Layout

```text
.
├── backend/                # Express + Mongoose API, services, seeders, Vitest suite
│   ├── src/
│   │   ├── config/         # Environment parsing, MongoDB Atlas DNS-safe connection
│   │   ├── controllers/    # HTTP handlers
│   │   ├── middleware/     # Auth, role guards, error handler, cache headers
│   │   ├── models/         # Mongoose schemas & compound indexes
│   │   ├── routes/         # Express routers mounted at /api/*
│   │   ├── scripts/        # seed, seed:demo, release-reservations (orders:release)
│   │   ├── services/       # Orders, payments, commissions, seller/admin/storefront domain logic
│   │   ├── tests/          # Vitest integration suite
│   │   └── validators/     # Zod request schemas
│   └── .env.example
├── frontend/               # Next.js 16.4.3 App Router storefront & dashboards
│   ├── e2e/                # Playwright + @axe-core/playwright end-to-end tests
│   ├── scripts/            # WCAG contrast check script
│   ├── src/
│   │   ├── app/            # Route segments, sitemap.ts, robots.ts, SEO metadata
│   │   ├── components/     # Design system UI primitives & layout shells
│   │   ├── features/       # Domain hooks, API clients, and views
│   │   └── lib/            # ApiClient with refresh/session-expiry recovery, helpers
│   └── .env.example
└── docs/
    └── portfolio-writeup.md
```

---

## Local Setup

### Prerequisites

- **Node.js** `20+` and **npm**
- **MongoDB Replica Set** (MongoDB Atlas cluster or local replica set, required for multi-document transactions in `runInTransaction`)
- **Cloudinary account** (required only if uploading new product/store images; demo seed works immediately using placeholder/seeded image URLs)

### 1. Backend Configuration

```bash
cd backend
npm install
cp .env.example .env
```

Edit `backend/.env` with your local values:

- `MONGODB_URI` — MongoDB Atlas or local replica set URI
- `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` — distinct random strings (at least 32 characters)
- `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` — bootstrap admin account created by `npm run seed`
- `CLIENT_URL` — `http://localhost:3000`

Seed categories + bootstrap admin, then optionally load realistic multi-seller demo data:

```bash
npm run seed
npm run seed:demo
```

> Pass `-- --reset` (`npm run seed:demo -- --reset`) to wipe and rebuild the demo catalog, demo users, sample orders, and reviews from scratch.

Demo credentials seeded by `seed:demo` (all share password `Demo1234!`):
- **Customer:** `customer.demo@example.com`
- **Active Sellers:** `seller.abebe@example.com`, `seller.addis@example.com`, `seller.lalibela@example.com`
- **Pending Seller Applicant:** `seller.selam@example.com`

Start the backend API (`http://localhost:5000`):

```bash
npm run dev
```

### 2. Frontend Configuration

```bash
cd frontend
npm install
cp .env.example .env.local
```

Verify `frontend/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:5000/api
API_ORIGIN=http://localhost:5000
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

Start the Next.js dev server (`http://localhost:3000`):

```bash
npm run dev
```

---

## Available Scripts

### Backend (`cd backend`)

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run Express API with `tsx watch` hot reload |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled `dist/server.js` |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run lint` | Run ESLint on `src/` |
| `npm test` | Run Vitest unit & integration test suite |
| `npm run seed` | Seed default categories and initial Admin account |
| `npm run seed:demo` | Seed multi-seller demo store (`-- --reset` wipes & reseeds) |
| `npm run orders:release` | Release stale `PENDING` payment reservations older than 30 minutes |

### Frontend (`cd frontend`)

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production `.next` bundle |
| `npm start` | Start production Next.js server |
| `npm run lint` | Run ESLint |
| `npm run test:e2e` | Run Playwright E2E + axe-core accessibility suite against local builds |
| `node scripts/contrast-check.mjs` | Verify theme foreground/background tokens meet WCAG AA contrast |

---

## Production Deployment Checklist

### 1. Database (MongoDB Atlas)
- Create a dedicated production cluster (replica set enabled) and an application DB user restricted to read/write on the marketplace database.
- Restrict Network Access to your backend host outbound IPs rather than open public access.

### 2. Backend Service
Deploy `backend/` (`npm run build && npm start`) to your Node host (Render, Railway, Fly.io, ECS, etc.) with production environment variables:
- `NODE_ENV=production`
- `ALLOW_PAYMENT_SIMULATION=false` *(or leave unset; `isSimulationAllowed()` disables outcome simulation automatically when `NODE_ENV === "production"`)*
- `CLIENT_URL=https://your-storefront-domain.com`
- Fresh 64+ character `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET`
- Production `MONGODB_URI`, `ADMIN_*`, and `CLOUDINARY_*` credentials
- Monitor `GET /api/health` for readiness/liveness checks.

### 3. Stale Reservation Cleanup Scheduler (`orders:release`)
If a buyer abandons an online checkout mid-payment or an external provider fails silently without callback, stock held in `PENDING` orders must be returned to sellable inventory. Schedule `orders:release` to run **every 15 minutes** (default cutoff: `30` minutes; pass a custom integer argument in minutes if desired):

**Linux / container cron:**
```cron
*/15 * * * * cd /app/backend && node dist/scripts/release-reservations.js >> /var/log/orders-release.log 2>&1
```

**Windows Task Scheduler / Managed Host Cron Job:**
- Working directory: `<repo>/backend`
- Command: `npm run orders:release` (after `npm run build` / or `npx tsx src/scripts/release-reservations.ts`)
- Interval: Every 15 minutes

### 4. Frontend Service
Deploy `frontend/` (`npm run build && npm start`) to Vercel or your Node host with:
- `API_ORIGIN=https://api.your-storefront-domain.com` (used by `next.config.ts` server-side `/api/:path*` rewrite)
- `NEXT_PUBLIC_API_URL=https://api.your-storefront-domain.com/api`
- `NEXT_PUBLIC_SITE_URL=https://your-storefront-domain.com` (used for canonical URLs, Open Graph metadata, `sitemap.xml`, and `robots.txt`)
