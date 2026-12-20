import Link from "next/link";
import { cx } from "@/components/ui";

/** Saved views above a list: a quiet segmented row, the current one raised. */
export function ViewTabs({ basePath, views, isActive }: {
  basePath: string;
  views: { label: string; params: Record<string, string> }[];
  isActive: (params: Record<string, string>) => boolean;
}) {
  return (
    <nav aria-label="Views" className="mb-4 flex flex-wrap gap-1">
      {views.map((v) => {
        const active = isActive(v.params);
        return (
          <Link
            key={v.label}
            href={`${basePath}?${new URLSearchParams(v.params)}`}
            aria-current={active ? "page" : undefined}
            className={cx(
              "inline-flex h-8 items-center rounded-lg px-3 text-sm transition-colors",
              active ? "bg-white text-stone-900 ring-1 ring-stone-900/10" : "text-stone-600 hover:bg-stone-900/[0.04] hover:text-stone-900",
            )}
          >
            {v.label}
          </Link>
        );
      })}
    </nav>
  );
}
