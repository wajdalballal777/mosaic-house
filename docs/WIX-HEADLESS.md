# Connecting Mosaic House to Wix Headless (optional)

**Status: not connected.** This project runs on its own (Node.js server + SQLite + Tap Payments) and
does **not** depend on Wix. Nothing in this document has been implemented or tested against a Wix
project yet. It explains how the code is organised so Wix could be added later, and what it would take.

## Why it can be adapted

Every business capability sits behind one service module on the server. Pages never talk to the
database directly — they only call the JSON API in `server/api/routes.js`. So Wix can replace a
service without rewriting the pages:

| Capability            | Current module                          | Wix Headless equivalent                                   |
|-----------------------|-----------------------------------------|-----------------------------------------------------------|
| Products & stock      | `server/services/catalog.js`            | Wix Stores (`@wix/stores` – products, inventory)           |
| Cart & checkout       | `server/services/pricing.js`, `orders.js` | Wix eCommerce (`@wix/ecom` – currentCart, checkout, orders) |
| Workshops & tables    | `server/services/availability.js`       | Wix Bookings (`@wix/bookings` – services, availability, bookings) |
| Payments              | `server/services/payments/*`            | Wix Payments via the Wix-hosted checkout page               |
| Customer accounts     | `server/services/auth.js`               | Wix Members (OAuth visitor / member tokens)                 |
| Event enquiries       | `routes.js` → `enquiries` table         | Wix Forms or a Wix CMS collection                           |
| Newsletter            | `newsletter` table                      | Wix Contacts / Email Marketing                              |

## What would need to be set up in Wix

1. A Wix project/site with the **Wix Stores**, **Wix Bookings** (and optionally Wix Forms) apps added.
2. A **headless client (OAuth app)** in the project's Headless Settings — this gives a *Client ID*
   used to issue visitor and member tokens. See Wix's "Set Up a Headless Client" guide.
3. The allowed **redirect / domain URLs** for the deployed site (needed for the Wix-hosted checkout
   and member login to return to this site).
4. Products, workshop services (as Bookings *classes/courses*), and studio-table services (as
   Bookings *appointments*) re-created in the Wix dashboard.
5. Payment methods: check in the Wix dashboard which methods Wix Payments supports for a Bahrain
   business. **BenefitPay support through Wix must be confirmed before choosing this route** — if
   it is not available, keep Tap Payments (this project) for checkout.

## Code changes it would need

1. `npm install @wix/sdk @wix/stores @wix/ecom @wix/bookings` and add `WIX_CLIENT_ID` to `.env`.
2. Write `server/services/wix/` adapters with the same function signatures as `catalog.js`,
   `availability.js` and `orders.js`, then switch the imports in `routes.js` (one line per module).
3. Replace the in-house hold/booking tables with Wix Bookings availability and booking creation.
4. Replace `createOrder()` with a Wix checkout + redirect session; the confirmation page would read
   the Wix order instead of the local one.
5. Keep the frontend, translations, design system and image registry unchanged.

## Trade-offs to discuss with the client

- **Keep this stack** if BenefitPay through Tap is a priority and the studio wants full control and
  no platform fees beyond the payment provider.
- **Move to Wix** if the team wants to manage products, schedules and orders in the Wix dashboard
  they may already use, and Wix's payment options cover their needs.
