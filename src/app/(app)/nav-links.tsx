"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

export type NavItem = { href: string; label: string; exact?: boolean };

export function NavLinks({ items, horizontal }: { items: NavItem[]; horizontal?: boolean }) {
  const pathname = usePathname();
  // Pick the single most specific match so /enquiries/pipeline doesn't also light up /enquiries.
  const active = items
    .filter((i) => (i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(i.href + "/")))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const activeHref =
    active ?? (pathname.startsWith("/enquiries/") ? "/enquiries" : undefined);

  return (
    <ul className={cx(horizontal ? "flex gap-1" : "space-y-0.5")}>
      {items.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            className={cx(
              "block rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap",
              activeHref === item.href ? "bg-emerald-50 text-emerald-900" : "text-stone-600 hover:bg-stone-100 hover:text-stone-900",
            )}
          >
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
