export const PERMISSIONS = {
  customer: [
    "profile:read-own",
    "profile:update-own",
    "movie:read",
    "cinema:read",
    "showtime:read",
    "seat:read",
    "seat:hold-own",
    "booking:create-own",
    "booking:read-own",
    "booking:cancel-own",
    "payment:create-own",
    "promo:apply-own",
    "review:create-own",
  ],
  cinema_staff: [
    "profile:read-own",
    "profile:update-own",
    "movie:read",
    "cinema:read-assigned",
    "showtime:read-assigned",
    "booking:create-counter",
    "booking:read-service",
    "ticket:validate",
    "payment:check-counter",
    "payment:verify",
    "report:read-shift",
  ],
  admin: ["*", "showtime:manage", "refund:decide"],
};

export function can(role, permission) {
  const permissions = PERMISSIONS[role] || [];
  return permissions.includes("*") || permissions.includes(permission);
}
