import Link from "next/link";

export function Pagination({ page, pageCount, total, params, basePath }: {
  page: number;
  pageCount: number;
  total: number;
  params: Record<string, string | undefined>;
  basePath: string;
}) {
  if (pageCount <= 1) return <p className="mt-3 text-xs text-stone-500">{total} record{total === 1 ? "" : "s"}</p>;
  const href = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
    sp.set("page", String(p));
    return `${basePath}?${sp}`;
  };
  return (
    <div className="mt-3 flex items-center justify-between text-sm text-stone-600">
      <span className="text-xs text-stone-500">{total} records · page {page} of {pageCount}</span>
      <div className="flex gap-2">
        {page > 1 && <Link className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 hover:bg-stone-50" href={href(page - 1)}>Previous</Link>}
        {page < pageCount && <Link className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 hover:bg-stone-50" href={href(page + 1)}>Next</Link>}
      </div>
    </div>
  );
}

export function str(v: string | string[] | undefined): string | undefined {
  return typeof v === "string" && v !== "" ? v : undefined;
}
