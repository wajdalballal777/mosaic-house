# Mosaic House Bahrain — website

Shop, studio bookings, event enquiries and one combined checkout, built from the
**“Piece by Piece”** concept presentation (Wajd Alballal, F2300050).

- **5 main pages:** Home · About · Shop (with product details) · Bookings (Workshops, Book a Table,
  Events & Parties on one page) · Cart → Checkout → Confirmation
- **English & Arabic** with full right-to-left layout (IBM Plex Sans Arabic)
- **One cart** for products, DIY kits, workshop seats and studio tables
- **Live availability** stored in a database, with seat holds that prevent double booking
- **Payments:** Tap Payments (cards, Apple Pay, BENEFIT/BenefitPay) with server-side verification,
  plus a clearly labelled **test mode** when no keys are configured
- Studio **admin dashboard** at `/admin`
- **Mosaic interactions:** glass-tile page transitions, a scroll-reactive medallion, an interactive
  tile wall, a “design your own tile” board, 3D tilt on pictures, tile-by-tile image reveals and
  drag-to-turn product images (all respect “reduce motion” settings)

## Quick start (Visual Studio Code)

Requirements: **Node.js 22.13 or newer** (`node -v`). There are **no npm packages to install** —
the server, database (SQLite) and tests use only what is built into Node.js.

```bash
cp .env.example .env        # then edit .env (optional for local testing)
npm start                   # → http://localhost:3000
```

In VS Code you can also press **F5** and choose **Run Mosaic House** (see `.vscode/launch.json`).

Other commands:

| Command            | What it does                                                         |
|--------------------|----------------------------------------------------------------------|
| `npm run dev`      | Starts the server and restarts it when you save a server file        |
| `npm test`         | Runs the end-to-end tests (cart, bookings, payments, security)       |
| `npm run check`    | Checks that every English text has an Arabic translation             |
| `npm run reset-db` | Deletes the local database (it is recreated on next start)           |

Without any keys the site runs in **TEST MODE**: checkout sends you to `/pay/test.html`, a page
labelled as a simulation where you choose *approved / declined / cancelled / pending*. No card details
are asked for and no money moves. Emails are written to `data/outbox/` so you can open them.

### Try the full journey

1. Shop → filter → open a product → **Add to Cart**
2. Bookings → Workshops → pick a date and session → **Add to cart**
3. Bookings → Book a Table → guests → project → date → time → **Add to cart**
4. Cart → promo code `PIECE10` (10% off shop items) or `WEEKDAY2` (BD 2 off bookings) → **Checkout**
5. Fill in details, choose delivery or collection and a payment method → **Pay**
6. On the test page choose an outcome → you return to a verified confirmation (or a clear failure page)

Switch to Arabic at any point with the **عربي** button — the cart and booking choices are kept.

Studio admin: set `ADMIN_TOKEN` in `.env`, restart, open `/admin` and paste the token.

## Project structure

```
server/
  index.js                 HTTP server, static pages, shared header/footer includes
  api/routes.js            JSON API (shop, bookings, enquiries, cart, orders, payments, auth, admin)
  services/
    catalog.js             products (JSON file) + live stock (database)
    availability.js        workshop sessions, studio table slots, seat holds (no overbooking)
    pricing.js             server-side pricing: VAT, delivery, gift wrap, promo codes
    orders.js              create order → payment → verify → confirm (idempotent)
    payments/tap.js        Tap Payments integration (Charges API, hosted payment page)
    payments/test.js       labelled test-mode provider
    email.js               confirmation & enquiry emails (Resend, or data/outbox/)
    auth.js                optional customer accounts (scrypt passwords, HttpOnly cookies)
  lib/                     env, database, http helpers, validation
database/schema.sql        tables for products, sessions, holds, bookings, orders, enquiries…
data/                      EDITABLE CONTENT (see below)
public/
  index.html about.html shop.html bookings.html cart.html   the five pages
  admin.html  pay/test.html  404.html
  partials/                head, header, footer, icon sprite (included on every page)
  assets/css/              tokens.css (palette, type) · base · components · pages
  assets/js/core/          i18n, cart, api, formatting, UI helpers
  assets/js/components/    layout (header/footer), product card
  assets/js/pages/         one script per page
  assets/js/data/images.js CENTRAL IMAGE REGISTRY
  assets/i18n/en.json ar.json   all website text in both languages
tests/journey.test.js      automated customer-journey and security tests
docs/WIX-HEADLESS.md       how Wix Headless could be connected (not done)
```

## Editing content (no code changes needed)

| To change…                                   | Edit                                    |
|----------------------------------------------|-----------------------------------------|
| Products, prices, sizes, options, stock seed | `data/catalog/products.json`            |
| Shop categories                              | `data/catalog/categories.json`          |
| Workshops, prices, capacity, weekly schedule | `data/bookings/workshops.json`          |
| Book a Table projects and prices             | `data/bookings/table-projects.json`     |
| Studio opening times, seats per slot, holds  | `data/bookings/booking-config.json`     |
| Event occasions and packages                 | `data/bookings/events.json`             |
| VAT, delivery fee, gift wrap, promo codes    | `data/site/store-config.json`           |
| Phone, WhatsApp, address, Instagram, hours   | `data/site/business.json`               |
| Any website text (English / Arabic)          | `public/assets/i18n/en.json`, `ar.json` |

JSON files are re-read automatically when saved. One-off workshop sessions, capacity changes,
cancelled sessions and blocked dates are managed in `/admin`. Stock is kept in the database after
the first start (adjust with `PATCH /api/admin/products/:id/stock`).

### Adding the real photos

All image areas are empty, styled placeholders. Put photos in `public/assets/img/photos/` and set
`src` and `alt` for the matching key in **`public/assets/js/data/images.js`** — e.g.

```js
"home.hero.main": { src: "/assets/img/photos/studio-tables.jpg", alt: "Guests making mosaics at the studio", ratio: "4 / 5", labelKey: "ph.studio" },
"product.tide-of-muharraq": { src: "/assets/img/photos/tide-of-muharraq.jpg", alt: "Blue mosaic wall piece", ... },
```

Every page reads from this one file. Recommended sizes: hero/product images 1600 px on the long side,
WebP or JPEG, matching the `ratio` shown.

## Mosaic design system (where things live)

| Element | File |
|---|---|
| Glass tile drawing, medallion, tile wall | `public/assets/js/core/mosaic.js` |
| Page transitions, scroll tile bar | `public/assets/js/components/transitions.js` |
| Tilt, image reveal, drag-to-turn, trail | `public/assets/js/components/interactions.js` |
| Design-your-own-tile board | `public/assets/js/components/mosaic-maker.js` |
| Mosaic styles (bands, logo, sections) | `public/assets/css/mosaic.css` |
| Tile bands and textures (SVG) | `public/assets/img/` |

## What is real and what is sample content

Taken from the current site (mosaichousebahrain.com, reviewed Dec 2026) — **confirm before launch**:
phone +973 3925 3943, WhatsApp +973 3630 5554, the tagline, the five shop categories, and the DIY kit
names and prices (BD 8.800–49.500), mini mosaic tiles (BD 1.650) and tile nipper (BD 8.800).

**Sample / placeholder** (marked `"sample": true` or “TODO” in the data files): artwork names and
prices, other tiles and tools, all workshop details and schedules, Book a Table projects, event
packages, opening hours, delivery fee, VAT setting, promo codes, policies, the About page story,
mission, vision and timeline (written in the studio's voice — please confirm with Mosaic House),
studio address, email and Instagram link. Product reviews start empty (customers can submit; the
studio approves in `/admin`) — no reviews were invented.

“View in Your Room” is a **prototype**: it shows the artwork to scale above a 200 cm sofa using the
product dimensions, and says clearly that AR is a future enhancement.

## Payments (Tap Payments)

[Tap Payments](https://developers.tap.company) operates in Bahrain and supports cards, Apple Pay and
BENEFIT (`src_bh.benefit`). The integration uses Tap's Charges API with Tap's hosted payment page, so
card details never reach this server.

1. Create a Tap merchant account and get **test** keys (`sk_test_…`) from the Tap dashboard.
2. Set `TAP_SECRET_KEY` (and `TAP_MERCHANT_ID` if provided) in `.env`. `PAYMENT_PROVIDER` switches to
   `tap` automatically.
3. Set `PUBLIC_URL` to the deployed address (Tap redirects back to `/cart?order=…` and posts to the
   webhook `/api/payments/webhook/tap`).
4. Ask Tap to enable Apple Pay and BENEFIT for your account (Apple Pay also needs domain verification
   in the Tap dashboard).
5. Test with Tap's test cards, then switch to the live key.

How payment safety is handled: prices are always recalculated on the server; the order is only
marked **paid** after the server fetches the charge from Tap and the amount and currency match;
webhook bodies are never trusted (the charge is re-fetched); confirmation is idempotent; declined,
cancelled and pending payments are shown clearly and the cart is kept for a retry. Test mode is
refused in production unless `ALLOW_TEST_PAYMENTS=true` is set for a staging site.

## Bookings and double-booking prevention

- Workshop sessions are generated from each workshop's weekly `schedule` (42 days ahead) and stored
  in the database; table slots come from `booking-config.json`.
- Adding a booking to the cart creates a **hold** (20 min) that reserves the seats. At checkout the
  hold is re-validated and extended (30 min) inside a database transaction; if it expired, the seats
  are re-acquired only if still free.
- All capacity checks run in `BEGIN IMMEDIATE` transactions, so two customers cannot take the last
  seat. The same email cannot book the same session twice, and confirmed bookings are created
  exactly once even if the redirect and webhook arrive together.

## Security summary

Server-side validation on every endpoint · rate limiting · same-origin check on API writes ·
Content-Security-Policy and security headers · secrets only in environment variables · scrypt password
hashing with HttpOnly SameSite cookies · admin endpoints protected by a bearer token (timing-safe
compare) · parameterised SQL everywhere · order details only visible with the order's private token.

## Deploying from GitHub

The app needs a **long-running Node server with a persistent disk** (for the SQLite file), so use a
host such as **Render, Railway, Fly.io or a VPS** rather than serverless hosting.

1. Create a GitHub repository and push this folder (`.gitignore` already excludes `.env` and the database).
2. **Render (simplest):** New → Blueprint → select the repo. `render.yaml` creates the web service
   with a 1 GB disk at `/var/data`. Fill in `PUBLIC_URL`, `TAP_SECRET_KEY`, `RESEND_API_KEY`,
   `EMAIL_FROM`, `STUDIO_EMAIL` in the dashboard. Every push to `main` redeploys.
3. **Any Docker host:** the included `Dockerfile` runs the site; mount a volume at `/data`.
4. Production checklist: `NODE_ENV=production`, long random `SESSION_SECRET` and `ADMIN_TOKEN`,
   HTTPS domain in `PUBLIC_URL`, Tap live key, email domain verified in Resend.

Build step: none (plain HTML/CSS/ES modules). `npm run check` can run as a CI/build check.

## Fonts

Fraunces (headings), DM Sans (body) and IBM Plex Sans Arabic (Arabic) load from Google Fonts in
`public/partials/head.html`. To self-host, download the WOFF2 files into `public/assets/fonts/`,
replace the Google link with `@font-face` rules, and remove the Google domains from the CSP in
`server/lib/http.js`.

## Technology note

The brief suggested React/Next.js. This build uses a dependency-free Node.js server with plain
HTML, CSS and JavaScript modules instead: it runs with no install step, has nothing to keep
updated for security, and every page is server-rendered HTML (good for SEO). The structure
(components, pages, services, data, translations) maps directly onto a Next.js app if the project
moves there later.
