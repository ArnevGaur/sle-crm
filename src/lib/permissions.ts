import type { Role } from "@/generated/prisma/enums";

// Phase 1 permission map.
const PERMISSIONS = {
  "customer:view": ["ADMIN", "MANAGEMENT", "SALES", "ACCOUNTS", "MARKETING"],
  "customer:edit": ["ADMIN", "MANAGEMENT", "SALES"],
  "enquiry:view": ["ADMIN", "MANAGEMENT", "SALES"],
  "enquiry:edit": ["ADMIN", "MANAGEMENT", "SALES"],
  "requirement:view": ["ADMIN", "MANAGEMENT", "SALES"],
  "requirement:edit": ["ADMIN", "MANAGEMENT", "SALES"],
  "quotation:view": ["ADMIN", "MANAGEMENT", "SALES", "ACCOUNTS"],
  "quotation:edit": ["ADMIN", "MANAGEMENT", "SALES"],
  // Sales quotations must be approved by one of these roles before they're sent.
  "quotation:approve": ["ADMIN", "MANAGEMENT"],
  "order:view": ["ADMIN", "MANAGEMENT", "SALES", "ACCOUNTS"],
  // Create orders from accepted quotations, move them along, edit delivery details.
  "order:edit": ["ADMIN", "MANAGEMENT", "SALES"],
  "order:cancel": ["ADMIN", "MANAGEMENT"],
  "payment:record": ["ADMIN", "MANAGEMENT", "ACCOUNTS"],
  "product:view": ["ADMIN", "MANAGEMENT", "SALES", "ACCOUNTS"],
  "product:manage": ["ADMIN", "MANAGEMENT"],
  "settings:manage": ["ADMIN", "MANAGEMENT"],
  "interaction:log": ["ADMIN", "MANAGEMENT", "SALES", "ACCOUNTS", "MARKETING"],
  "lead:manage": ["ADMIN", "MANAGEMENT"],
  "user:manage": ["ADMIN"],
  // Marketing: see campaigns and work the WhatsApp click-to-send queue.
  "campaign:view": ["ADMIN", "MANAGEMENT", "MARKETING", "SALES"],
  "campaign:whatsapp": ["ADMIN", "MANAGEMENT", "MARKETING", "SALES"],
  // Create campaigns and send email / automatic WhatsApp to a whole segment.
  "campaign:manage": ["ADMIN", "MANAGEMENT", "MARKETING"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}
