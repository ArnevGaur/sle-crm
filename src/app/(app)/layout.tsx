import { Suspense } from "react";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { ROLE_LABELS } from "@/lib/labels";
import { logoutAction } from "@/server/actions/auth";
import { Skeleton } from "@/components/ui";
import { NavLinks, type NavItem } from "./nav-links";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-stone-200 bg-white md:flex">
        <Link href="/" className="block px-5 pt-6 pb-5">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-800">Soul Love &amp; Earth</span>
          <span className="block text-lg font-semibold text-stone-900">CRM</span>
        </Link>
        <Suspense fallback={<NavSkeleton />}>
          <Sidebar />
        </Suspense>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <Suspense fallback={<div className="h-12 border-b border-stone-200 bg-white md:hidden" />}>
          <MobileBar />
        </Suspense>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
    </div>
  );
}

async function navItems(): Promise<{ items: NavItem[]; user: Awaited<ReturnType<typeof getCurrentUser>> }> {
  const user = await getCurrentUser();
  if (!user) return { items: [], user };
  const items: NavItem[] = [{ href: "/", label: "Dashboard", exact: true }];
  if (can(user.role, "customer:view")) items.push({ href: "/customers", label: "Customers" });
  if (can(user.role, "enquiry:view")) {
    items.push({ href: "/enquiries/pipeline", label: "Pipeline" });
    items.push({ href: "/enquiries", label: "Enquiries", exact: true });
  }
  if (can(user.role, "lead:manage")) items.push({ href: "/admin/leads", label: "Lead capture" });
  if (can(user.role, "user:manage")) items.push({ href: "/admin/users", label: "Team & access" });
  return { items, user };
}

async function Sidebar() {
  const { items, user } = await navItems();
  return (
    <>
      <nav className="flex-1 px-3">
        <NavLinks items={items} />
      </nav>
      {user && (
        <div className="border-t border-stone-200 px-5 py-4">
          <p className="truncate text-sm font-medium text-stone-900">{user.name}</p>
          <p className="truncate text-xs text-stone-500">{ROLE_LABELS[user.role]}</p>
          <form action={logoutAction}>
            <button className="mt-2 text-xs font-medium text-stone-600 hover:text-stone-900">Sign out</button>
          </form>
        </div>
      )}
    </>
  );
}

async function MobileBar() {
  const { items, user } = await navItems();
  return (
    <div className="border-b border-stone-200 bg-white md:hidden">
      <div className="flex items-center justify-between px-4 py-3">
        <span className="font-semibold">SLE CRM</span>
        {user && (
          <form action={logoutAction}>
            <button className="text-xs font-medium text-stone-600">Sign out</button>
          </form>
        )}
      </div>
      <div className="overflow-x-auto px-2 pb-2">
        <NavLinks items={items} horizontal />
      </div>
    </div>
  );
}

function NavSkeleton() {
  return (
    <div className="space-y-2 px-3">
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-8" />
      ))}
    </div>
  );
}
