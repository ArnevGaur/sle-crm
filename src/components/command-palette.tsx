"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FileText, Inbox, Plus, Search, ShoppingBag, User, type LucideIcon } from "lucide-react";
import type { SearchHit } from "@/app/api/search/route";
import { Spinner, cx } from "@/components/ui";

export type PaletteAction = { label: string; href: string; group: "Create" | "Go to"; keywords?: string };

const OPEN_EVENT = "sle:open-search";
const KIND: Record<SearchHit["kind"], { label: string; icon: LucideIcon }> = {
  customer: { label: "Customers", icon: User },
  enquiry: { label: "Enquiries", icon: Inbox },
  quotation: { label: "Quotations", icon: FileText },
  order: { label: "Orders", icon: ShoppingBag },
};

type Row = { key: string; group: string; title: string; meta?: string; href: string; icon: LucideIcon };

/** Opens the palette from anywhere (sidebar button, mobile bar). */
export function openSearch() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function SearchTrigger({ className, compact }: { className?: string; compact?: boolean }) {
  const [mac, setMac] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- platform is only known in the browser
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
  }, []);
  return (
    <button type="button" onClick={openSearch} className={className} aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}>
      <Search aria-hidden size={16} strokeWidth={1.5} className="shrink-0 opacity-60" />
      {!compact && <span className="flex-1 text-left">Search</span>}
      {!compact && <kbd className="rounded border border-current/20 px-1.5 font-sans text-[11px] leading-5 opacity-60">{mac ? "⌘K" : "Ctrl K"}</kbd>}
    </button>
  );
}

export function CommandPalette({ actions }: { actions: PaletteAction[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);

  const show = useCallback(() => {
    setQuery("");
    setHits([]);
    setActive(0);
    setOpen(true);
    dialog.current?.showModal();
    requestAnimationFrame(() => input.current?.focus());
  }, []);
  const close = useCallback(() => dialog.current?.close(), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (dialog.current?.open) close();
        else show();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, show);
    };
  }, [show, close]);

  // Debounced server search; stale responses are dropped.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        const data = (await r.json()) as { hits: SearchHit[] };
        setHits(data.hits);
        setActive(0);
      } catch {
        /* aborted or offline: keep previous results */
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  const rows = useMemo<Row[]>(() => {
    const q = query.trim().toLowerCase();
    const matching = actions.filter((a) => !q || `${a.label} ${a.keywords ?? ""}`.toLowerCase().includes(q));
    const actionRows = matching.map((a) => ({
      key: `a:${a.href}`,
      group: a.group,
      title: a.label,
      href: a.href,
      icon: a.group === "Create" ? Plus : ArrowRight,
    }));
    const hitRows = q.length >= 2 ? hits.map((h) => ({ key: `${h.kind}:${h.id}`, group: KIND[h.kind].label, title: h.title, meta: h.meta, href: h.href, icon: KIND[h.kind].icon })) : [];
    // Records first when searching; shortcuts first when the box is empty.
    return q.length >= 2 ? [...hitRows, ...actionRows.slice(0, 4)] : actionRows;
  }, [actions, hits, query]);

  const go = (row: Row | undefined) => {
    if (!row) return;
    close();
    router.push(row.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(rows.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(rows[active]);
    }
  };

  useEffect(() => {
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, listId]);

  const searching = query.trim().length >= 2;
  return (
    <dialog
      ref={dialog}
      onClose={() => setOpen(false)}
      onClick={(e) => e.target === dialog.current && close()}
      aria-label="Search"
      className="m-0 mx-auto mt-[12vh] w-[min(640px,calc(100vw-2rem))] max-w-none bg-transparent p-0 backdrop:bg-stone-950/30 backdrop:backdrop-blur-[2px] open:backdrop:animate-fade"
    >
      {open && (
        <div className="animate-pop overflow-hidden rounded-2xl border border-stone-900/[0.08] bg-white shadow-[0_24px_64px_-16px_rgba(20,17,13,0.35)]">
          <div className="flex items-center gap-3 border-b border-stone-900/[0.08] px-4">
            <Search aria-hidden size={18} strokeWidth={1.5} className="shrink-0 text-stone-400" />
            <input
              ref={input}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Search customers, enquiries, quotations, orders"
              aria-label="Search"
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={rows[active] ? `${listId}-${active}` : undefined}
              className="h-14 min-w-0 flex-1 bg-transparent text-base text-stone-900 placeholder:text-stone-400 focus:outline-none"
            />
            {loading && <Spinner className="text-stone-400" />}
            <kbd className="rounded border border-stone-900/10 px-1.5 text-[11px] leading-5 text-stone-500">Esc</kbd>
          </div>
          <ul id={listId} role="listbox" aria-label="Results" className="max-h-[min(420px,60vh)] overflow-y-auto p-2">
            {rows.length === 0 && (
              <li className="px-3 py-8 text-center text-sm text-stone-500">{searching && !loading ? `No matches for “${query.trim()}”` : "Type a name, phone number or ID"}</li>
            )}
            {rows.map((r, i) => {
              const Icon = r.icon;
              const heading = i === 0 || rows[i - 1].group !== r.group;
              return (
                <li key={r.key} role="presentation">
                  {heading && <p className="px-3 pt-3 pb-1.5 text-xs text-stone-500">{r.group}</p>}
                  <div
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    onMouseMove={() => setActive(i)}
                    onClick={() => go(r)}
                    className={cx(
                      "flex h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm transition-colors",
                      i === active ? "bg-stone-100 text-stone-900" : "text-stone-700",
                    )}
                  >
                    <Icon aria-hidden size={16} strokeWidth={1.5} className={i === active ? "text-emerald-800" : "text-stone-400"} />
                    <span className="min-w-0 truncate">{r.title}</span>
                    {r.meta && <span className="ml-auto min-w-0 truncate pl-3 text-xs text-stone-500">{r.meta}</span>}
                    {!r.meta && i === active && <span className="ml-auto text-xs text-stone-400">Enter</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </dialog>
  );
}
