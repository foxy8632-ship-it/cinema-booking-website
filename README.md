# Cinema Booking Website

A Next.js App Router and MySQL cinema booking MVP based on the supplied CRUD, authentication and RBAC examples. It has three roles: `admin`, `customer` and `cinema_staff`.

## Included

- Public movie and cinema browsing, movie details and showtimes
- Customer registration and login with bcrypt password hashes and an HTTP-only JWT cookie
- Seat selection with expiring holds (live countdown), booking checkout with **PromptPay QR**, promo codes and a clearly labelled demo payment
- Payment verification list for Cinema Staff/Admin, printable receipts, counter payments by cash / card terminal / PromptPay
- Admin revenue dashboard (7-day chart, top movies, payment methods), promo-code management and bookings CSV export
- Cinema and screen presets, custom seat categories, public cinema ordering, multi-date/multi-screen scheduling, and bulk showtime cancellation
- Customer ticket history, booking cancellation and QR ticket reference
- Cinema Staff counter sales, shift summary and one-time check-in by booking reference
- Admin movie, cinema, showtime and account/role management
- Customer movie reviews after the screening
- API permission checks, record ownership checks and audit events

## Setup

1. Install Node.js 20.9 or newer and MySQL 8 or compatible MariaDB.
2. Copy `env.example` to `.env.local`. Set the MySQL connection, a long random `JWT_SECRET`, and the initial Admin email/password (at least 12 characters). Keep `.env.local` private.
3. Install packages with `npm install`.
4. Create the database tables with `npm run db:init`, or import `database/schema.sql` in MySQL. For an existing database, apply each missing migration by filename: `001_refund_decisions.sql` (only if not previously applied), `002_movie_poster_crop.sql`, `003_cinema_photos.sql`, `004_thb_seat_categories.sql`, `005_movie_display_order.sql`, `006_cinema_display_order.sql`, `007_screen_presets_and_seat_categories.sql`, `008_screen_type_catalog.sql`, `009_auditorium_seat_layouts.sql`, `010_showtime_seat_layout_snapshots.sql`, `011_shared_seat_layout_presets.sql`, `012_showtime_visibility_booking_windows.sql`, and `006_payments_promos.sql`. The two `006_` files contain separate upgrades. Run each migration once; fresh installs from `schema.sql` already include these changes. Migration 004 renames seat categories and rescales demo MMK-style values by 100; it is not an exchange-rate conversion and must not be run on real-money data.
5. Create the demo Admin and sample cinema, movies, showtime and seats with `npm run db:seed`.
6. Start the site with `npm run dev`, then open `http://localhost:3000`.

To restore an SQL backup without overwriting an existing database, run `npm run db:restore -- "C:\path\to\cinema_booking.sql"`. The default target is `cinema_booking_restored`; set `RESTORE_DB_NAME` to use another new database name.

## Deploy to TiDB Cloud and Vercel

1. Create a TiDB Cloud Starter cluster in Singapore (`ap-southeast-1`) and copy its connection endpoint, port, username and generated password. TiDB Cloud connections require TLS; use `DB_SSL=true`. The Vercel functions are configured for Singapore (`sin1`) in `vercel.json`.
2. Create a private GitHub repository and push this project. `.gitignore` excludes `.env.local`, `.env.tidb.local`, build output and dependencies. Do not upload either environment file.
3. For the first database setup, copy `env.example` to `.env.tidb.local`, fill in the TiDB connection values and a strong admin email/password, then run `npm run db:init:tidb` followed by `npm run db:seed:tidb`. The seed creates the sample cinema catalog and initial Admin account. Keep the file private; it is ignored by Git.
4. Import the repository into Vercel and add the app's environment variables from `.env.example` in the Vercel project settings. Use `DB_SSL=true`, the TiDB values, and a new production-only `JWT_SECRET`. Set `DEMO_PAYMENT_ENABLED=false` unless the demo payment flow is intentionally wanted. Add `DB_SSL_CA_BASE64` only when TiDB supplies a CA certificate that is not already trusted by Node.js.
5. Deploy, then open the public URL and confirm the catalog loads. Environment-variable changes in Vercel require a new deployment.

The project guide used for this deployment describes the TiDB Cloud → GitHub → Vercel sequence: <https://melivecode.com/en/article/dit205/05-deploy-tidb-vercel-en>.

## Troubleshooting

If the movie page says the movie list is unavailable, open `http://localhost:3000/api/movies?status=now_showing`. Confirm MySQL is running, `database/schema.sql` has been imported into `cinema_booking`, and the DB values in `.env.local` match your MySQL setup. Then run `npm run db:seed` and restart `npm run dev`. The browser error now points to these checks instead of failing while parsing an empty response.

The seeded film titles are examples shown in the supplied cinema plan, not a verified current catalog. Update the catalog, ratings, media and showtimes in the Admin pages before using the site for a real cinema.

Movie posters are entered as direct HTTP/HTTPS image URLs in Admin → Movies. The form previews the URL before saving and lets Admin adjust horizontal/vertical crop position and zoom. The saved crop is used on the movie cards and detail page. A link to an image search or a web page is not itself a poster image. Movie Description is stored in the existing `synopsis` database column and shown on the movie details page.

Cinema photos are entered as direct HTTP/HTTPS image URLs in Admin → Cinemas. They appear on the public Cinemas page and beside each cinema's showtimes. Existing cinema records need a photo URL added by an Admin; without one, the UI shows its cinema icon fallback.

The screen type catalog starts with 4DX, GLS, Screen X, LED, Dolby Atmos, VIP Cinema and Normal screen. Admins can add, rename and delete unused types in Admin → Cinemas. Screen type IDs stay stable when names change, and a type cannot be deleted while cinema screens use it. Each auditorium has its own named, editable seat layout in Admin → Seat layouts; the shared reference preset chooser is not used. New unsaved screens receive a starting arrangement based on screen type. Admins can add screens, reorder cinemas for the public catalog, and schedule selected movies across multiple screens, dates and times. Bulk cancellation can remove upcoming screenings for one movie across all cinemas or a selected group; paid bookings are marked for refund review.

Admin movie deletion is permanent and also removes that movie's showtimes, bookings/tickets, demo payment rows and reviews. The confirmation dialog lists this effect before deletion.

Admin user deletion is permanent and removes that account's own bookings/tickets, payment and refund-decision rows, and reviews. Bookings made by a staff member on behalf of other customers stay in place. The signed-in Admin and the final active Admin account cannot be deleted.

## Roles

- **Admin** manages the catalog, cinema setup, schedules, refund decisions, users, roles and system reports, and can permanently delete other user accounts while preserving at least one active Admin.
- **Customer** sees public catalog data and can manage only their own bookings, tickets and reviews.
- **Cinema Staff** can make counter bookings, see their own shift totals and check tickets for their assigned cinema. They cannot manage users or approve refunds.

Public registration always creates a Customer. An Admin can promote an account to Cinema Staff and assign a cinema. Role and ownership checks run in API handlers. The Proxy only provides early redirects and is not the authorization boundary.

## Payments

Customer checkout offers two methods (each can be switched off from `.env.local`):

- **PromptPay QR** (shown when `PROMPTPAY_ID` is set). The QR is a standard Thai PromptPay payload built locally with the exact amount, so no extra package or payment gateway is needed. The customer transfers, types the transfer reference and presses "I have transferred". The booking stays `pending` with a `verifying` payment and the seats are held for `PAYMENT_VERIFY_MINUTES`. Cinema Staff (own cinema) or Admin compare it with the bank statement and press Confirm or Reject. Confirm issues the ticket; Reject releases the seats.
- **Demo payment** (`DEMO_PAYMENT_ENABLED=true`). Instant, no money moves. Set it to `false` for real use.

Counter sales record how the money was received: cash (optional change helper), card terminal or PromptPay. Staff shift totals are split by method.

Promo codes are created by Admin (percent 1-90 or fixed amount, minimum order, max uses, expiry). A code is applied to the pending booking at checkout or at the counter; the payable total never drops below 1. Usage is counted when the booking is paid.

PromptPay is verified by a person, not by the bank: this project has no bank API or webhook. Paid booking cancellations are still marked `refund_pending`; an Admin records approve/decline, but no money is transferred automatically. The QR on the ticket contains only the booking reference.

## Performance and safety

- Expired-hold cleanup runs at most once every 5 seconds on read-only endpoints (seat writes always force it).
- "My tickets" loads seats in one query instead of one query per booking.
- New indexes for hold cleanup, upcoming showtimes and payment status (migration 006).
- In-memory rate limits on sign-in, registration, seat holds, promo attempts and payment attempts (per server instance).
- Sign-in compares against a dummy hash for unknown emails; security headers are set in `next.config.mjs`; public movie/cinema lists send short shared-cache headers.

## Routes

- Public: `/`, `/movies`, `/movies/[id]`, `/cinemas`
- Customer: `/register`, `/login`, `/book/[showtimeId]`, `/checkout/[bookingId]`, `/account/tickets`, `/account/receipt/[reference]`, `/account/password`
- Cinema Staff: `/staff`
- Admin: `/admin`, `/admin/movies`, `/admin/cinemas`, `/admin/seats`, `/admin/showtimes`, `/admin/bookings`, `/admin/promos`, `/admin/users`

## Notes about the supplied references

The cinema plan PDF is used as a route and layout reference. The three ZIP projects are code examples for CRUD, password hashing/JWT authentication, and RBAC. The implementation adapts their patterns to this booking site. Requirements shown in example documents are treated as reference material; the roles in this app are Admin, Customer, and Cinema Staff because Cinema Staff is needed for counter sales and ticket entry.

## Configuration

`NEXT_PUBLIC_CURRENCY` is set to `THB` by default. `BOOKING_CANCELLATION_HOURS` controls the customer cancellation cutoff for paid bookings. `PROMPTPAY_ID` (mobile 10 digits, national/tax ID 13 or e-wallet 15), `PAYMENT_VERIFY_MINUTES` (default 30) and `DEMO_PAYMENT_ENABLED` (default true) control payments.



### Seat layouts

Open **Admin → Seat layouts** and select a cinema screen to set that screen's name and named layout preset. Each screen has an independent saved layout. Edit, duplicate, reorder, or remove rows; adjust left/right margins and spacing; and use **Aisles & screen** to add/move/resize vertical aisles and set screen width, distance, and alignment. Seat categories and THB prices remain editable. Layout changes can be undone or redone, and unsaved changes can be discarded. Saved layouts are copied into newly scheduled showtimes with a visual snapshot; existing showtimes, seat IDs, bookings, reservations, and ticket prices remain unchanged.

