// The account roles admin Users shows and filters by. Client-safe.
//
// Adding a role later (Support, Manager…) starts here: one entry gives it a
// label, a filter option and a badge. Its permissions are a separate job:
// lib/auth-role-guard.ts (which sign-in it uses), requireAdmin, and the
// role enums in actions/admin-users.ts and lib/admin/users-data.ts.

import type { AdminUserRole } from "@/lib/admin/users-data";

export interface UserRoleDef {
  value: AdminUserRole;
  /** One account: "Admin". */
  label: string;
  /** The filter option: "Admins". */
  plural: string;
  /** Works on the admin panel rather than using the product. */
  staff: boolean;
}

export const USER_ROLES: UserRoleDef[] = [
  { value: "user", label: "Customer", plural: "Customers", staff: false },
  { value: "admin", label: "Admin", plural: "Admins", staff: true },
];

export const USER_ROLE_VALUES = USER_ROLES.map((r) => r.value);

export const roleDef = (role: string): UserRoleDef => USER_ROLES.find((r) => r.value === role) ?? USER_ROLES[0];
