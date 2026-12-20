import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { ROLE_LABELS } from "@/lib/labels";
import { logoutAction } from "@/server/actions/auth";
import { NavLinks, type NavItem } from "./nav-links";
import { Toaster } from "@/components/toast";
import { CommandPalette, SearchTrigger, type PaletteAction } from "@/components/command-palette";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-emerald-950 text-white md:flex">
        <Link href="/" className="flex items-center gap-3 px-6 pt-6 pb-8">
          <Image src="/sle-mark.png" alt="" width={28} height={37} priority />
          <span className="leading-tight">
            <span className="block font-display text-lg font-medium">Soul Love &amp; Earth</span>
            <span className="block text-xs text-white/50">CRM</span>
          </span>
        </Link>
        <div className="px-3 pb-4">
          <SearchTrigger className="flex h-9 w-full items-center gap-2.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm text-white/65 transition-colors hover:bg-white/[0.08] hover:text-white" />
        </div>
        <Suspense fallback={<NavSkeleton />}>
          <Sidebar />
        </Suspense>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <Suspense fallback={<div className="h-24 bg-emerald-950 md:hidden" />}>
          <MobileBar />
        </Suspense>
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
      <Toaster />
      <Suspense>
        <Palette />
      </Suspense>
    </div>
  );
}

async function navItems(): Promise<{ items: NavItem[]; user: Awaited<ReturnType<typeof getCurrentUser>> }> {
  const user = await getCurrentUser();
  if (!user) return { items: [], user };
  const items: NavItem[] = [{ href: "/", label: "Dashboard", icon: "dashboard", exact: true }];
  if (can(user.role, "customer:view")) items.push({ href: "/customers", label: "Customers", icon: "customers" });
  if (can(user.role, "enquiry:view")) {
    items.push({ href: "/enquiries/pipeline", label: "Pipeline", icon: "pipeline" });
    items.push({ href: "/enquiries", label: "Enquiries", icon: "enquiries", exact: true });
  }
  if (can(user.role, "requirement:view")) items.push({ href: "/requirements", label: "Requirements", icon: "requirements" });
  if (can(user.role, "quotation:view")) items.push({ href: "/quotations", label: "Quotations", icon: "quotations" });
  if (can(user.role, "order:view")) {
    items.push({ href: "/orders", label: "Orders", icon: "orders" });
    items.push({ href: "/payments", label: "Payments", icon: "payments" });
  }
  if (can(user.role, "campaign:view")) items.push({ href: "/marketing", label: "Marketing", icon: "marketing" });
  if (can(user.role, "product:view")) items.push({ href: "/products", label: "Products", icon: "products" });
  if (can(user.role, "lead:manage")) items.push({ href: "/admin/leads", label: "Lead capture", icon: "leads", group: "admin" });
  if (can(user.role, "settings:manage")) items.push({ href: "/admin/settings", label: "Company & quotations", icon: "settings", group: "admin" });
  if (can(user.role, "user:manage")) items.push({ href: "/admin/users", label: "Team & access", icon: "team", group: "admin" });
  return { items, user };
}

async function Palette() {
  const { items, user } = await navItems();
  if (!user) return null;
  const create: PaletteAction[] = [];
  if (can(user.role, "enquiry:edit")) {
    create.push({ label: "Add lead", href: "/enquiries/new", group: "Create", keywords: "new enquiry customer" });
    create.push({ label: "Import leads from Excel", href: "/enquiries/import", group: "Create", keywords: "csv upload" });
  }
  if (can(user.role, "customer:edit")) create.push({ label: "New customer", href: "/customers/new", group: "Create" });
  if (can(user.role, "requirement:edit")) create.push({ label: "New requirement sheet", href: "/requirements/new", group: "Create" });
  if (can(user.role, "quotation:edit")) create.push({ label: "New quotation", href: "/quotations/new", group: "Create", keywords: "quote" });
  if (can(user.role, "campaign:manage")) create.push({ label: "New campaign", href: "/marketing/new", group: "Create", keywords: "marketing email whatsapp invite broadcast" });
  const goTo: PaletteAction[] = items.map((i) => ({ label: i.label, href: i.href, group: "Go to" }));
  return <CommandPalette actions={[...create, ...goTo]} />;
}

async function Sidebar() {
  const { items, user } = await navItems();
  return (
    <>
      <nav className="flex-1 overflow-y-auto px-3">
        <NavLinks items={items} />
      </nav>
      {user && (
        <div className="flex items-center justify-between gap-3 border-t border-white/10 px-6 py-4">
          <div className="min-w-0">
            <p className="truncate text-sm text-white">{user.name}</p>
            <p className="truncate text-xs text-white/50">{ROLE_LABELS[user.role]}</p>
          </div>
          <form action={logoutAction}>
            <button className="rounded-md px-2 py-1 text-xs text-white/65 transition-colors hover:bg-white/[0.06] hover:text-white">Sign out</button>
          </form>
        </div>
      )}
    </>
  );
}

async function MobileBar() {
  const { items, user } = await navItems();
  return (
    <div className="bg-emerald-950 text-white md:hidden">
      <div className="flex items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2">
          <Image src="/sle-mark.png" alt="" width={20} height={26} />
          <span className="font-display text-base font-medium">Soul Love &amp; Earth</span>
        </Link>
        <div className="flex items-center gap-1">
          <SearchTrigger compact className="flex size-9 items-center justify-center rounded-lg text-white/80 hover:bg-white/10" />
          {user && (
            <form action={logoutAction}>
              <button className="px-2 text-xs text-white/65">Sign out</button>
            </form>
          )}
        </div>
      </div>
      <div className="overflow-x-auto px-2 pb-2">
        <NavLinks items={items} horizontal />
      </div>
    </div>
  );
}

function NavSkeleton() {
  return (
    <div className="space-y-0.5 px-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-9 rounded-lg bg-white/[0.04]" />
      ))}
    </div>
  );
}
