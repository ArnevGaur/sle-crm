"use client";

import { useEffect, useId, useState } from "react";
import { inputClass } from "@/components/ui";

export type PickedCustomer = { id: string; code: string; name: string; phone: string; businessName?: string | null; city?: string | null };

/** Type-ahead search over customers; writes the chosen id to a hidden input. */
export function CustomerPicker({ name, initial, invalid }: { name: string; initial?: PickedCustomer | null; invalid?: boolean }) {
  const [selected, setSelected] = useState<PickedCustomer | null>(initial ?? null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickedCustomer[]>([]);
  const [loading, setLoading] = useState(false);
  const listId = useId();

  const searching = !selected && query.trim().length >= 2;
  const visible = searching ? results : [];

  useEffect(() => {
    if (!searching) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/customers/search?q=${encodeURIComponent(query)}`, { signal: ctrl.signal });
        if (res.ok) setResults((await res.json()).results);
      } catch {
        /* aborted */
      } finally {
        setLoading(false);
      }
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, searching]);

  if (selected) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2">
        <input type="hidden" name={name} value={selected.id} />
        <div className="text-sm">
          <p className="font-medium text-stone-900">{selected.name}</p>
          <p className="text-xs text-stone-600">{selected.code} · {selected.phone}{selected.businessName ? ` · ${selected.businessName}` : ""}</p>
        </div>
        <button type="button" onClick={() => { setSelected(null); setQuery(""); }} className="text-sm font-medium text-emerald-800 hover:underline">
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input type="hidden" name={name} value="" />
      <input
        id={name}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search by name, phone, email or ID…"
        autoComplete="off"
        role="combobox"
        aria-expanded={visible.length > 0}
        aria-controls={listId}
        aria-invalid={invalid}
        className={inputClass}
      />
      {searching && (
        <ul id={listId} role="listbox" className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-stone-200 bg-white py-1 shadow-lg">
          {loading && visible.length === 0 && <li className="px-3 py-2 text-sm text-stone-500">Searching…</li>}
          {!loading && visible.length === 0 && <li className="px-3 py-2 text-sm text-stone-500">No match. Switch to “New customer” to add them.</li>}
          {visible.map((c) => (
            <li key={c.id} role="option" aria-selected={false}>
              <button type="button" onClick={() => setSelected(c)} className="block w-full px-3 py-2 text-left hover:bg-stone-50">
                <span className="block text-sm font-medium text-stone-900">{c.name}</span>
                <span className="block text-xs text-stone-500">{c.code} · {c.phone}{c.city ? ` · ${c.city}` : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
