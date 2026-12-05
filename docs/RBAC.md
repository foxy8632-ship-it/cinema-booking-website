# ReelSeat role access

The attached cinema plan and sample applications are references for the student project. This table describes the website implemented in this folder.

| Role | Features | Actions |
| --- | --- | --- |
| Customer | Public movies, cinemas, showtimes; own account, tickets, receipts and promo use; reviews | Browse/search, register/sign in, hold seats, apply a promo code, pay by PromptPay QR (or demo), view receipt, view/cancel own eligible booking, change password, review a watched movie |
| Cinema Staff | Assigned cinema schedule, counter sales, shift totals, ticket entry | Create counter sale (cash / card terminal / PromptPay, optional promo) for assigned cinema, confirm or reject PromptPay transfers for that cinema, look up ticket by reference, check in a valid ticket, change own password |
| Admin | Catalog, cinema/screen setup, showtimes/seat prices, all bookings/refund decisions, users/roles, dashboard | Create/edit/archive, reorder, or permanently delete movies; create/edit/deactivate cinemas and add screens; create/cancel showtimes; inspect bookings; approve or decline pending refund requests; verify PromptPay transfers for all cinemas; create/disable promo codes; view revenue report and export bookings as CSV; change user role/status; assign Cinema Staff to a cinema; permanently delete other user accounts and their owned booking/payment/refund/review history; change own password |

Cinema Staff have `payment:verify` (own cinema only); Customers have `promo:apply-own`.

Admin has the explicit `showtime:manage` permission for listing, creating, and cancelling showtimes, and `refund:decide` to approve or decline refund requests. The Admin wildcard continues to grant the other administrative permissions.

## Access rules implemented

- Public registration always creates a Customer. Only an Admin can promote an account.
- Cinema Staff must be assigned an active cinema. Their showtimes, counter sales, booking lookups and ticket check-in are limited to that cinema.
- Customers can access only their own booking and password operations.
- The final active Admin cannot be demoted or disabled.
- Admins cannot delete their own account or the final active Admin. User deletion permanently removes that user's account, owned bookings and tickets, payments/refund decisions, and reviews in a transaction; staff-created bookings for other customers are retained and their creator reference is cleared by the database.
- Every API action performs server-side permission and ownership checks. The Next.js Proxy only redirects early; it is not the authorization boundary.
- Passwords are stored with bcrypt hashes. The login session is an HTTP-only, signed JWT cookie.
- Demo payment and refund statuses do not transfer money. PromptPay payments are confirmed by a person (Staff/Admin), never by the customer.
- Payment attempts, promo attempts, seat holds, sign-in and registration are rate limited.
