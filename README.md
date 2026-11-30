# Rose's Store — Offline-First Inventory & Price Manager

![Performance](https://img.shields.io/badge/Lighthouse%20Performance-99-166534?style=flat-square)
![Accessibility](https://img.shields.io/badge/Lighthouse%20Accessibility-100-166534?style=flat-square)
![Best Practices](https://img.shields.io/badge/Lighthouse%20Best%20Practices-100-166534?style=flat-square)
![Java](https://img.shields.io/badge/Java-25-943f4d?style=flat-square)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.2.0-943f4d?style=flat-square)
![React](https://img.shields.io/badge/React%20%2B%20Vite-PWA-c98c7c?style=flat-square)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-655456?style=flat-square)

> **Dedicated to my mom, Rose.**
>
> For every early morning, every market run, and every busy day spent behind the counter with warmth, patience, and hard work. This app was built for you—in your favorite colors—to make every single day at the shop a little lighter, faster, and calmer.

---

## Why I Built This

Running a busy neighborhood retail shop comes with a hundred tiny mental loads happening all at once: remembering single vs. carton/pack prices across dozens of flavors and sizes, keeping up with frequent supplier price changes, spotting perishable stock before it expires on the shelf, and trying to remember what an item last cost when heading back to the wholesale market.

Paper price books get smudged, outdated, or buried under stock. Generic cloud POS tools are bloated, slow, expensive, and freeze the moment mobile data drops.

I built **Rose's Store** specifically around how my mom actually works:

* **Instant counter lookup without internet:** Every search, price check, and edit runs locally in IndexedDB in under 10ms—even in airplane mode or during poor network coverage.
* **Two-tap price updates at the counter:** Tapping any item slides up a focused numeric-keypad sheet so she never has to hunt through cluttered forms while a customer is waiting.
* **No more forgotten market prices or missed restocks:** A one-tap **Out of Stock** toggle builds a categorized market restock list complete with each item's **last recorded price**, ready to send straight to WhatsApp in one tap.
* **Remote help from my laptop:** When supplier prices change across an entire brand or product line, I can open the exact same app on my MacBook, update every size and flavor in seconds using the desktop spreadsheet editor, and her phone picks up the new prices automatically on its next sync.

---

## Designed for Rose

The interface is crafted around my mom's favorite colors—**Rose Gold**, **Warm Peach**, and a subtle touch of **Lilac**—engineered with strict accessibility and outdoor daylight legibility in mind:

* **60-30-10 Visual Balance:** Warm peach-alabaster surfaces (`#FAF6F4`) and crisp white bordered cards (`#FFFFFF`) keep the screen calm and glare-proof; deep espresso-charcoal typography (`#23191B`) delivers high contrast; burnished rose gold (`#943F4D`) highlights primary actions.
* **Semantic Separation:** Urgent expiry warnings (crimson and amber) always pair color with icons, thick left card accents, and clear text so alerts never blend into the rose-gold brand palette.
* **One-Handed Mobile Ergonomics:** Minimum `48px` touch targets, `16px+` form inputs (preventing iOS Safari auto-zoom), tabular Naira (`₦`) digits, and consistent **`dd/mm/yyyy`** dates across both read-only badges and custom calendar pickers.

---

## Key Features

### Mobile Counter Experience (`< 1024px`)
* **PIN-Protected Access:** Clean 6-digit numeric keypad backed by BCrypt and long-lived JWTs (180 days) so she unlocks her phone once and stays signed in.
* **Instant Multi-Term Search:** Precomputed local `searchText` filters across brand, product name, flavors, and bulk labels (e.g., `indomie onion`, `hollandia 1l`) with zero network calls.
* **Quick-Edit Bottom Sheet:** Update single prices, carton/pack prices, expiry dates, optional stock counts, and **In Stock / Out of Stock** toggles in two taps.
* **Add / Edit Item Builder:** Brand autocomplete from local stock, large category chips, one-tap variant duplication across flavors, smart Perishable toggle (shared or per-option expiry dates), and client-side photo compression with Safari-safe `ArrayBuffer` storage.
* **Expiring Soon Dashboard:** Chronological view grouped into **Expired & Urgent (≤ 7 Days)**, **8–30 Days**, and **31–60 Days**, with a one-tap **Restocked** flow to log the new batch's expiry date immediately.
* **Market Restock List & WhatsApp Export:** Lists every out-of-stock variant grouped by category with its last recorded price, plus one-tap **Send to WhatsApp** and offline **Copy List**.

### Desktop Bulk Price Editor (`>= 1024px`)
* **Responsive Admin Cockpit:** Automatically swaps the mobile bottom bar for a dedicated left sidebar on desktop screens.
* **Spreadsheet-Grade Editing:** Filter simultaneously by Category, Brand, and Size/Flavor (with one-click **Clear Filters**), edit single price, bulk label, bulk price, and strict `dd/mm/yyyy` expiry dates inline, and navigate rapidly using `Enter`, `Shift + Enter`, and `Tab`.
* **Batch Price Adjustments:** Select multiple rows and apply `+₦50`, `+₦100`, `+₦500`, `+₦1,000`, custom `+₦`, custom `+%`, or **Set Exact ₦** in one action.
* **One-Click Offline Backups:** Export the entire store catalog directly from IndexedDB as a dated `.csv` spreadsheet or `.json` backup file.

### Offline-First Sync & PWA Architecture
* **Local Source of Truth:** React components read reactively from Dexie.js (`useLiveQuery`) and never block on network requests.
* **Delta Sync & Conflict Safety:** Client-generated UUIDv4 primary keys allow conflict-free offline creation. Background sync runs in strict order—push queued product mutations → push compressed images → pull server deltas with a 5-second overlap window—using per-variant Last-Write-Wins (LWW) resolution and exponential retry backoff.
* **Installable Standalone PWA:** Custom Rose Gold home-screen icons (`180x180`, `192x192`, `512x512`, maskable `512x512`), Workbox precaching for instant airplane-mode boot, `CacheFirst` versioned image caching (`?v={imageVersion}`), `NetworkOnly` API routes, and a non-intrusive update prompt (`registerType: 'prompt'`).

---

## Lighthouse Mobile Audit

Verified against the production PWA build (`vite build` + `vite preview`) in Chrome Incognito on throttled Mobile emulation:

| Category | Score | Highlights |
| :--- | :---: | :--- |
| **Performance** | **99 / 100** | Non-blocking fonts, 0ms Total Blocking Time, 0 Cumulative Layout Shift |
| **Accessibility** | **100 / 100** | WCAG AA/AAA text contrast, semantic landmarks, accessible touch targets |
| **Best Practices** | **100 / 100** | Zero console errors, offline Service Worker boot, clean asset delivery |

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend & PWA** | React, Vite 8, `vite-plugin-pwa` (Workbox), `lucide-react`, Standalone CSS Design Tokens |
| **Offline Storage** | Dexie.js (IndexedDB), `dexie-react-hooks`, `browser-image-compression` |
| **Backend API** | Spring Boot 4.2.0, Java 25, Spring Data JPA (Hibernate 7), Jakarta Bean Validation |
| **Authentication** | Spring Security 7, BCrypt Store PIN, Stateless HS256 JWT (Nimbus JOSE) |
| **Database & Migrations** | PostgreSQL 17, Flyway (`V1` schema, `V2` stock tracking, `dev`-only seed data), Docker Compose |

---

## API Overview

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/health` | Public | Server liveness and UTC timestamp |
| `POST` | `/api/auth/unlock` | Public | Validates store PIN and issues a 180-day Bearer JWT |
| `GET` | `/api/sync?since={iso}` | Bearer | Delta pull of updated & soft-deleted products + variants |
| `POST` | `/api/sync/push` | Bearer | Atomic transactional push with per-variant Last-Write-Wins |
| `PATCH` | `/api/products/bulk-prices` | Bearer | Atomic multi-variant price updates from the desktop editor |
| `PUT` | `/api/products/{id}/image` | Bearer | Stores compressed image bytes (`<= 150 KB`, JPEG/WebP/PNG) |
| `GET` | `/api/products/{id}/image` | Bearer | Streams image bytes with `immutable` 1-year `Cache-Control` |
| `DELETE` | `/api/products/{id}/image` | Bearer | Removes product image and resets `image_version` |

---

## Project Structure

```text
store-inventory/
├── docker-compose.yaml                      # Local PostgreSQL 17 container
├── backend/                                 # Spring Boot 4.2.0 REST API (Java 25)
│   ├── pom.xml
│   └── src/main/
│       ├── java/com/store/inventory/
│       │   ├── config/                      # AppProperties, SecurityConfig (JWT + CORS)
│       │   ├── controller/                  # Health, Auth, Sync, Product, ProductImage
│       │   ├── dto/                         # Java 25 record DTOs & validation
│       │   ├── entity/                      # Product, ProductVariant, ProductImage (BYTEA)
│       │   ├── exception/                   # Global @RestControllerAdvice error handler
│       │   ├── repository/                  # JPA repositories with @EntityGraph
│       │   ├── security/                    # JwtService, JwtAuthenticationFilter
│       │   └── service/                     # AuthService, SyncService, ProductImageService
│       └── resources/
│           ├── application*.yaml            # Base, dev, and prod profile configs
│           └── db/
│               ├── migration/               # V1__init_schema.sql, V2__add_stock_tracking.sql
│               └── dev-seed/                # R__dev_seed_data.sql (dev profile only)
└── frontend/                                # React + Vite Offline-First PWA
    ├── index.html
    ├── vite.config.js                       # vite-plugin-pwa manifest & Workbox rules
    ├── public/                              # Branded SVG/PNG icons (180, 192, 512, maskable)
    ├── scripts/
    │   └── generate-pwa-icons.mjs           # Vector-to-PNG icon generator
    └── src/
        ├── db/inventoryDb.js                # Dexie.js IndexedDB schema & search builder
        ├── services/                        # apiClient, inventoryService, syncEngine
        ├── components/                      # PIN keypad, ProductCard, QuickEdit, DateInputDMY, PWA toast
        ├── pages/                           # Catalog, Expiry, Restock, ProductForm, BulkPriceEditor, Backup
        ├── styles/                          # Standalone CSS tokens & component stylesheets
        └── utils/formatters.js              # Naira (₦), dd/mm/yyyy, and expiry calculations
```

---

## Local Development Setup

### Prerequisites
* **Docker Desktop** (for local PostgreSQL 17)