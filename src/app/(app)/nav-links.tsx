"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  ClipboardList,
  FileText,
  Inbox,
  KanbanSquare,
  LayoutDashboard,
  Megaphone,
  Package,
  Radio,
  ShoppingBag,
  Wallet,
  Users,
  UserCog,
  type LucideIcon,
} from "lucide-react";
import { cx } from "@/components/ui";

const ICONS = {
  dashboard: LayoutDashboard,
  customers: Users,
  pipeline: KanbanSquare,
  enquiries: Inbox,
  requirements: ClipboardList,
  quotations: FileText,
  orders: ShoppingBag,
  payments: Wallet,
  products: Package,
  marketing: Megaphone,
  leads: Radio,
  settings: Building2,
  team: UserCog,
} satisfies Record<string, LucideIcon>;

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; exact?: boolean; group?: "admin" };

export function NavLinks({ items, horizontal }: { items: NavItem[]; horizontal?: boolean }) {
  const pathname = usePathname();
  // Pick the single most specific match so /enquiries/pipeline doesn't also light up /enquiries.
  const active = items
    .filter((i) => (i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(i.href + "/")))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const activeHref = active ?? (pathname.startsWith("/enquiries/") ? "/enquiries" : undefined);

  if (horizontal) {
    return (
      <ul className="flex gap-1">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={activeHref === item.href ? "page" : undefined}
              className={cx(
                "flex h-8 items-center rounded-lg px-3 text-sm whitespace-nowrap transition-colors",
                activeHref === item.href ? "bg-white/10 text-white" : "text-white/65 hover:text-white",
              )}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  const main = items.filter((i) => !i.group);
  const admin = items.filter((i) => i.group === "admin");
  return (
    <>
      <NavList items={main} activeHref={activeHref} />
      {admin.length > 0 && (
        <>
          <p className="mt-6 mb-2 px-3 text-xs text-white/45">Administration</p>
          <NavList items={admin} activeHref={activeHref} />
        </>
      )}
    </>
  );
}

function NavList({ items, activeHref }: { items: NavItem[]; activeHref?: string }) {
  return (
    <ul className="space-y-0.5">
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const current = activeHref === item.href;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={current ? "page" : undefined}
              className={cx(
                "relative flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-brass-400",
                current ? "bg-white/[0.08] text-white" : "text-white/65 hover:bg-white/[0.04] hover:text-white",
              )}
            >
              {current && <span aria-hidden className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-brass-400" />}
              <Icon aria-hidden size={16} strokeWidth={1.5} className={current ? "text-brass-300" : "text-white/50"} />
              {item.label}
              <PendingHint />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Fixed-size dot at the end of a nav row that glows while its page is loading. */
function PendingHint() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={cx(
        "ml-auto size-1.5 rounded-full bg-brass-400 transition-opacity duration-150",
        pending ? "animate-pulse opacity-100" : "opacity-0",
      )}
    />
  );
}
