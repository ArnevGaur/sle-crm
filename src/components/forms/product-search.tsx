"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { formatMoneyExact } from "@/lib/money";
import { imageSrc } from "@/lib/quote-image";
import type { Currency } from "@/lib/currency";
import { cx, inputClass } from "@/components/ui";

export type SearchableProduct = {
  id: string;
  name: string;
  sku: string | null;
  category: string | null;
  imageUrl: string | null;
  unitPrice: number;
  unitPriceAed: number | null;
};

const MAX_RESULTS = 40;

/** Type-ahead over the product catalogue: matches every word against name, SKU and category. */
export function ProductSearch<P extends SearchableProduct>({
  products,
  currency,
  linked,
  label,
  onPick,
}: {
  products: P[];
  currency: Currency;
  linked: boolean;
  label: string;
  onPick: (p: P) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);

  const index = useMemo(
    () =>
      products.map((p) => ({
        p,
        hay: [p.name, p.sku, p.category]
          .filter(Boolean)
          .join(" ")
          .toLowerCase(),
      })),
    [products],
  );
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = words.length
    ? index.filter((x) => words.every((w) => x.hay.includes(w)))
    : index;
  const results = matches.slice(0, MAX_RESULTS).map((x) => x.p);

  function choose(p: P) {
    onPick(p);
    setQuery("");
    setOpen(false);
  }

  function move(delta: number) {
    if (!results.length) return;
    const next = (active + delta + results.length) % results.length;
    setActive(next);
    listRef.current?.children[next]?.scrollIntoView({ block: "nearest" });
  }

  return (
    <div className="relative w-full max-w-md">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-stone-400"
        strokeWidth={1.5}
      />
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown")
            {
            e.preventDefault();
            setOpen(true);
            move(1);
          }
          else if (e.key === "ArrowUp") {
            e.preventDefault();
            move(-1);
          }
          else if (e.key === "Enter" && open && results[active])
            {
            e.preventDefault();
            choose(results[active]);
          }
          else if (e.key === "Escape") setOpen(false);
        }}
        placeholder={
          linked
            ? "Change product…"
            : "Search products by name, SKU or category"
        }
        autoComplete="off"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={
          open && results[active]
            ? `${listId}-${results[active].id}`
            : undefined
        }
        className={cx(inputClass, "!py-1.5 pl-9 text-sm")}
      />
      {open && (
        <ul
          id={listId}
          ref={listRef}
          role="listbox"
          className="animate-pop absolute z-20 mt-1 max-h-80 w-full min-w-80 overflow-auto rounded-xl border border-stone-900/[0.08] bg-white py-1 shadow-[0_8px_24px_-8px_rgba(31,27,22,0.18)]"
        >
          {results.length === 0 && (
            <li className="px-3 py-2 text-sm text-stone-500">
              No product matches “{query}”. Type the line by hand instead.
            </li>
          )}
          {results.map((p, i) => {
            const price = currency === "AED" ? p.unitPriceAed : p.unitPrice;
            const src = imageSrc(p.imageUrl, { width: 96 });
            return (
              <li
                key={p.id}
                id={`${listId}-${p.id}`}
                role="option"
                aria-selected={i === active}
              >
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(p)}
                  className={cx(
                    "flex w-full items-center gap-3 px-3 py-2 text-left",
                    i === active && "bg-stone-100",
                  )}
                >
                  <span className="size-10 shrink-0 overflow-hidden rounded-md border border-stone-900/[0.06] bg-stone-50">
                    {src && (
                      // eslint-disable-next-line @next/next/no-img-element -- Shopify CDN thumbnail
                      <img
                        src={src}
                        alt=""
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-stone-900">
                      {p.name}
                    </span>
                    <span className="block truncate text-xs text-stone-500">
                      {[p.category, p.sku].filter(Boolean).join(" · ") ||
                        "Catalogue"}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-stone-600">
                    {price === null
                      ? `No ${currency} price`
                      : formatMoneyExact(price, currency)}
                  </span>
                </button>
              </li>
            );
          })}
          {matches.length > MAX_RESULTS && (
            <li className="px-3 py-2 text-xs text-stone-500">
              {matches.length - MAX_RESULTS} more. Keep typing to narrow down
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
