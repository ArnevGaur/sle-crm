import type { Role } from "@/generated/prisma/enums";

// Phase 1 permission map. Extend as Requirements/Quotations/Orders/Payments screens land.
const PERMISSIONS = {
  "customer:view": ["ADMIN", "MANAGEMENT", "SALES", "ACCOUNTS", "MARKETING"],
  "customer:edit": ["ADMIN", "MANAGEMENT", "SALES"],
  "enquiry:view": ["ADMIN", "MANAGEMENT", "SALES"],
  "enquiry:edit": ["ADMIN", "MANAGEMENT", "SALES"],
  "interaction:log": ["ADMIN", "MANAGEMENT", "SALES", "ACCOUNTS", "MARKETING"],
  "lead:manage": ["ADMIN", "MANAGEMENT"],
  "user:manage": ["ADMIN"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}
