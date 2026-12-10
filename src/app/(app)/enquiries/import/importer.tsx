"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { WorkBook, WorkSheet } from "xlsx";
import type { LeadSource } from "@/generated/prisma/enums";
import { SOURCE_LABELS, options } from "@/lib/labels";
import {
  IMPORT_FIELDS,
  TEMPLATE_HEADERS,
  autoMap,
  isSerialColumn,
  rowProblem,
  type ColumnMapping,
  type ImportFieldKey,
  type ImportRow,
} from "@/lib/lead-import";
import { importRowsAction, startImportAction, type ImportOptions, type RowResult } from "@/server/actions/import";
import { Alert, Badge, Button, Card, cx, filterClass } from "@/components/ui";

type XLSXModule = typeof import("xlsx");
const loadXlsx = () => import("xlsx") as Promise<XLSXModule>;

type Sheet = { headers: string[]; rows: { row: number; cells: string[] }[] };
type Parsed = { fileName: string; workbook: WorkBook; sheetNames: string[]; sheet: string; data: Sheet };

const CHUNK = 100;
const pad = (n: number) => String(n).padStart(2, "0");

/** Reads every cell as text. Excel dates become "YYYY-MM-DD" (plus time if any), without timezone shifts. */
function readSheet(X: XLSXModule, ws: WorkSheet): Sheet {
  if (!ws["!ref"]) return { headers: [], rows: [] };
  const range = X.utils.decode_range(ws["!ref"]);
  const grid: { row: number; cells: string[] }[] = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const cells: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[X.utils.encode_cell({ r, c })];
      let v = "";
      if (cell && cell.v !== undefined && cell.v !== null) {
        if (cell.t === "n" && cell.z && X.SSF.is_date(cell.z as string)) {
          const d = X.SSF.parse_date_code(cell.v as number);
          v = `${d.y}-${pad(d.m)}-${pad(d.d)}${d.H || d.M ? `T${pad(d.H)}:${pad(d.M)}` : ""}`;
        } else if (cell.t === "d" && cell.v instanceof Date) {
          const d = cell.v;
          v = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        } else if (cell.t === "b") {
          v = cell.v ? "yes" : "no";
        } else {
          v = String(cell.v).trim(); // numbers as raw digits, so phone numbers never become 9.88E+09
        }
      }
      cells.push(v);
    }
    grid.push({ row: r + 1, cells });
  }
  const headerIdx = grid.slice(0, 10).findIndex((g) => g.cells.filter(Boolean).length >= 2);
  if (headerIdx < 0) return { headers: [], rows: [] };
  const headers = grid[headerIdx].cells.map((h, i) => h || `Column ${i + 1}`);
  const rows = grid.slice(headerIdx + 1).filter((g) => g.cells.some(Boolean));
  return { headers, rows };
}

function toImportRow(headers: string[], cells: string[], mapping: ColumnMapping, keepExtras: boolean): ImportRow {
  const out: ImportRow = {};
  const extras: string[] = [];
  mapping.forEach((field, i) => {
    const value = cells[i]?.trim();
    if (!value) return;
    if (!field) {
      if (keepExtras && !isSerialColumn(headers[i])) extras.push(`${headers[i]}: ${value}`);
      return;
    }
    const joiner = field === "description" || field === "notes" ? "\n" : " ";
    out[field] = out[field] ? `${out[field]}${joiner}${value}` : value;
  });
  if (extras.length) out.description = [out.description, ...extras].filter(Boolean).join("\n");
  return out;
}

export function Importer() {
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>([]);
  const [keepExtras, setKeepExtras] = useState(true);
  const [opts, setOpts] = useState<ImportOptions>({ defaultSource: "OTHER", ifCustomerExists: "add" });
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<RowResult[] | null>(null);

  const mappedRows = useMemo(
    () => (parsed ? parsed.data.rows.map((r) => ({ row: r.row, data: toImportRow(parsed.data.headers, r.cells, mapping, keepExtras) })) : []),
    [parsed, mapping, keepExtras],
  );
  const problems = useMemo(() => mappedRows.filter((r) => rowProblem(r.data)).length, [mappedRows]);
  const mappedFields = new Set(mapping.filter(Boolean));
  const hasContactColumn = mappedFields.has("phone") || mappedFields.has("email");

  async function onFile(file: File | undefined) {
    setError(null);
    setResults(null);
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) return setError("That file is over 15 MB. Please split it or remove unused sheets.");
    setReading(true);
    try {
      const X = await loadXlsx();
      const workbook = X.read(await file.arrayBuffer(), {
        type: "array",
        cellDates: false, // keep Excel date serials; converted timezone-free in readSheet
        cellNF: true, // keep number formats, which is how date cells are recognised
        raw: true, // CSV: keep text as typed (dd/mm/yyyy is parsed the Indian way later)
        dense: false,
      });
      const sheetNames = workbook.SheetNames.filter((n) => workbook.Sheets[n]?.["!ref"]);
      if (!sheetNames.length) throw new Error("empty");
      // Skip cover / instructions tabs: start on the first sheet that has a table.
      const first = sheetNames.find((n) => readSheet(X, workbook.Sheets[n]).rows.length > 0) ?? sheetNames[0];
      selectSheet(X, { fileName: file.name, workbook, sheetNames, sheet: first, data: { headers: [], rows: [] } }, first);
    } catch {
      setParsed(null);
      setError("Couldn't read that file. Please upload an Excel (.xlsx, .xls) or CSV file.");
    } finally {
      setReading(false);
    }
  }

  function selectSheet(X: XLSXModule, base: Parsed, sheet: string) {
    const data = readSheet(X, base.workbook.Sheets[sheet]);
    if (!data.headers.length || !data.rows.length) {
      setParsed({ ...base, sheet, data });
      setMapping([]);
      setError(`The sheet “${sheet}” has no header row with data under it.`);
      return;
    }
    setError(null);
    setParsed({ ...base, sheet, data });
    setMapping(autoMap(data.headers));
  }

  async function downloadTemplate() {
    const X = await loadXlsx();
    const ws = X.utils.aoa_to_sheet([
      TEMPLATE_HEADERS,
      ["Asha Menon", "+91 98450 12345", "asha@example.com", "", "", "", "", "Bengaluru", "Karnataka", "560001", "India", "Individual", "Instagram", "Jute rugs 5x7", "Home décor", "Wants 2 rugs for living room", "New", "", "High", "", "05/12/2026", "08/12/2026", "", "Yes", "No"],
      ["Rohit Shah", "9820012345", "", "", "Cafe Verde", "27ABCDE1234F1Z5", "12 Hill Road", "Mumbai", "Maharashtra", "400050", "India", "Business", "Exhibition", "Gift hampers x 40", "Gifting", "Corporate Diwali gifting", "Quotation sent", "", "Medium", "", "01/12/2026", "", "", "", ""],
    ]);
    ws["!cols"] = TEMPLATE_HEADERS.map((h) => ({ wch: Math.max(12, h.length + 2) }));
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws, "Leads");
    X.writeFile(wb, "SLE-lead-import-template.xlsx");
  }

  async function runImport() {
    if (!parsed) return;
    setError(null);
    const start = await startImportAction(parsed.fileName, mappedRows.length);
    if (!start.batchId) return setError(start.error ?? "Couldn't start the import.");
    const all: RowResult[] = [];
    setProgress({ done: 0, total: mappedRows.length });
    for (let i = 0; i < mappedRows.length; i += CHUNK) {
      const chunk = mappedRows.slice(i, i + CHUNK);
      let res: Awaited<ReturnType<typeof importRowsAction>>;
      try {
        res = await importRowsAction(start.batchId, chunk, opts);
      } catch {
        res = { error: "Connection problem" };
      }
      if (res.error || !res.results) {
        all.push(...chunk.map((r) => ({ row: r.row, status: "error" as const, message: res.error ?? "Not imported" })));
      } else {
        all.push(...res.results);
      }
      setProgress({ done: Math.min(i + CHUNK, mappedRows.length), total: mappedRows.length });
    }
    setProgress(null);
    setResults(all);
  }

  async function downloadReport() {
    if (!parsed || !results) return;
    const X = await loadXlsx();
    const byRow = new Map(parsed.data.rows.map((r) => [r.row, r.cells]));
    const label = { created: "Created", added: "Added to existing customer", skipped: "Skipped", error: "Error" } as const;
    const aoa = [
      ["Row", "Result", "Message", "Customer", "Enquiry", ...parsed.data.headers],
      ...results.map((r) => [
        r.row,
        label[r.status],
        [r.message, ...(r.warnings ?? [])].filter(Boolean).join("; "),
        r.customer?.code ?? "",
        r.enquiryCode ?? "",
        ...(byRow.get(r.row) ?? []),
      ]),
    ];
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(aoa), "Import report");
    X.writeFile(wb, `Import report - ${parsed.fileName.replace(/\.[^.]+$/, "")}.xlsx`);
  }

  function reset() {
    setParsed(null);
    setResults(null);
    setMapping([]);
    setError(null);
  }

  // ── Results ──
  if (results) {
    const n = (s: RowResult["status"]) => results.filter((r) => r.status === s).length;
    const attention = results.filter((r) => r.status === "error" || r.status === "skipped" || r.warnings?.length);
    return (
      <Card title={`Imported ${parsed?.fileName ?? ""}`}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="New leads (new customers)" value={n("created")} tone="good" />
          <Stat label="Added to existing customers" value={n("added")} tone="good" />
          <Stat label="Skipped" value={n("skipped")} />
          <Stat label="Errors" value={n("error")} tone={n("error") ? "bad" : undefined} />
        </div>
        {attention.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-sm font-medium text-stone-800">Rows that need a look ({attention.length})</p>
            <div className="max-h-80 overflow-auto rounded-lg border border-stone-200">
              <table className="min-w-full text-sm">
                <thead className="sticky top-0 bg-stone-50 text-left text-xs text-stone-500">
                  <tr><th className="px-3 py-2">Row</th><th className="px-3 py-2">Result</th><th className="px-3 py-2">Details</th></tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {attention.slice(0, 300).map((r) => (
                    <tr key={r.row}>
                      <td className="px-3 py-1.5 text-stone-500">{r.row}</td>
                      <td className="px-3 py-1.5 whitespace-nowrap">
                        <Badge className={r.status === "error" ? "bg-red-50 text-red-800 ring-red-200" : r.status === "skipped" ? "bg-stone-50 text-stone-700 ring-stone-300" : "bg-amber-50 text-amber-800 ring-amber-200"}>
                          {r.status === "error" ? "Error" : r.status === "skipped" ? "Skipped" : "Imported, with notes"}
                        </Badge>
                      </td>
                      <td className="px-3 py-1.5 text-stone-700">{[r.message, ...(r.warnings ?? [])].filter(Boolean).join(" · ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/enquiries" className="inline-flex items-center rounded-lg bg-emerald-800 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-900">View enquiries</Link>
          <Button type="button" variant="secondary" onClick={downloadReport}>Download full report</Button>
          <Button type="button" variant="ghost" onClick={reset}>Import another file</Button>
        </div>
      </Card>
    );
  }

  // ── Step 1: choose a file ──
  if (!parsed) {
    return (
      <Card>
        <div className="space-y-4">
          {error && <Alert>{error}</Alert>}
          <label
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 px-6 py-12 text-center hover:border-emerald-700 hover:bg-emerald-50/40"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              onFile(e.dataTransfer.files[0]);
            }}
          >
            <span className="text-sm font-medium text-stone-900">{reading ? "Reading file…" : "Choose a file or drag it here"}</span>
            <span className="mt-1 text-xs text-stone-500">Excel (.xlsx, .xls) or CSV · up to 5,000 rows</span>
            <input type="file" accept=".xlsx,.xls,.csv,.ods" className="sr-only" disabled={reading} onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          <p className="text-sm text-stone-600">
            Any column layout works: name, phone, email, city, product, source, status, dates and so on are recognised by their
            headings. Need a starting point?{" "}
            <button type="button" onClick={downloadTemplate} className="font-medium text-emerald-800 hover:underline">Download the template</button>.
          </p>
        </div>
      </Card>
    );
  }

  // ── Step 2: check columns and options, then import ──
  const preview = mappedRows.slice(0, 5);
  const shownFields = IMPORT_FIELDS.filter((f) => mappedFields.has(f.key));
  return (
    <div className="space-y-6">
      {error && <Alert>{error}</Alert>}
      <Card
        title={`${parsed.fileName} · ${parsed.data.rows.length} rows`}
        actions={<Button type="button" variant="ghost" className="px-2 py-1 text-xs" onClick={reset}>Choose a different file</Button>}
      >
        {parsed.sheetNames.length > 1 && (
          <div className="mb-4 flex items-center gap-2 text-sm">
            <label htmlFor="sheet" className="text-stone-600">Sheet</label>
            <select
              id="sheet"
              value={parsed.sheet}
              className={filterClass}
              onChange={async (e) => selectSheet(await loadXlsx(), parsed, e.target.value)}
            >
              {parsed.sheetNames.map((n) => <option key={n}>{n}</option>)}
            </select>
          </div>
        )}
        <p className="mb-3 text-sm text-stone-600">Check that each column goes to the right place. Columns set to “Don&apos;t import” are skipped{keepExtras ? " (or added to the enquiry details, see below)" : ""}.</p>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-stone-100 text-left text-xs uppercase tracking-wide text-stone-500">
                <th className="py-2 pr-3 font-medium">Column in your file</th>
                <th className="py-2 pr-3 font-medium">Example</th>
                <th className="py-2 font-medium">Goes to</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {parsed.data.headers.map((h, i) => {
                const example = parsed.data.rows.find((r) => r.cells[i])?.cells[i] ?? "";
                return (
                  <tr key={i}>
                    <td className="py-2 pr-3 font-medium text-stone-900">{h}</td>
                    <td className="max-w-xs truncate py-2 pr-3 text-stone-500" title={example}>{example || "—"}</td>
                    <td className="py-2">
                      <select
                        aria-label={`Field for column ${h}`}
                        value={mapping[i] ?? ""}
                        className={cx(filterClass, !mapping[i] && "text-stone-400")}
                        onChange={(e) => {
                          const next = [...mapping];
                          next[i] = e.target.value as ImportFieldKey | "";
                          setMapping(next);
                        }}
                      >
                        <option value="">Don&apos;t import</option>
                        {IMPORT_FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Options">
        <div className="grid grid-cols-1 gap-5 text-sm md:grid-cols-3">
          <div>
            <label htmlFor="defaultSource" className="mb-1 block font-medium text-stone-800">Source for rows without one</label>
            <select
              id="defaultSource"
              value={opts.defaultSource}
              className={filterClass}
              onChange={(e) => setOpts({ ...opts, defaultSource: e.target.value as LeadSource })}
            >
              {options(SOURCE_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <fieldset>
            <legend className="mb-1 font-medium text-stone-800">If the phone or email is already a customer</legend>
            <label className="flex items-center gap-2"><input type="radio" name="exists" checked={opts.ifCustomerExists === "add"} onChange={() => setOpts({ ...opts, ifCustomerExists: "add" })} className="accent-emerald-800" /> Add a new enquiry to that customer</label>
            <label className="mt-1 flex items-center gap-2"><input type="radio" name="exists" checked={opts.ifCustomerExists === "skip"} onChange={() => setOpts({ ...opts, ifCustomerExists: "skip" })} className="accent-emerald-800" /> Skip the row</label>
          </fieldset>
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={keepExtras} onChange={(e) => setKeepExtras(e.target.checked)} className="mt-1 accent-emerald-800" />
            <span><span className="font-medium text-stone-800">Keep unmatched columns</span><br /><span className="text-stone-600">Add them to the enquiry details so nothing from the sheet is lost.</span></span>
          </label>
        </div>
      </Card>

      <Card title="Preview (first 5 rows)">
        {!hasContactColumn && <div className="mb-3"><Alert>Match at least one column to Phone or Email. Leads need a way to contact them.</Alert></div>}
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-stone-100 text-left text-xs uppercase tracking-wide text-stone-500">
                <th className="py-2 pr-3 font-medium">Row</th>
                {shownFields.map((f) => <th key={f.key} className="py-2 pr-3 font-medium whitespace-nowrap">{f.label}</th>)}
                <th className="py-2 font-medium">Check</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {preview.map((r) => {
                const problem = rowProblem(r.data);
                return (
                  <tr key={r.row} className="align-top">
                    <td className="py-2 pr-3 text-stone-500">{r.row}</td>
                    {shownFields.map((f) => <td key={f.key} className="max-w-[16rem] truncate py-2 pr-3" title={r.data[f.key]}>{r.data[f.key] ?? ""}</td>)}
                    <td className="py-2 whitespace-nowrap">{problem ? <span className="text-red-700">{problem}</span> : <span className="text-emerald-800">OK</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button type="button" onClick={runImport} disabled={!!progress || !hasContactColumn}>
            {progress ? `Importing ${progress.done} of ${progress.total}…` : `Import ${mappedRows.length} rows`}
          </Button>
          {problems > 0 && <span className="text-sm text-amber-800">{problems} row{problems === 1 ? "" : "s"} without a valid phone or email will be reported as errors.</span>}
        </div>
        {progress && (
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-stone-100">
            <div className="h-full bg-emerald-700 transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "good" | "bad" }) {
  return (
    <div className={cx("rounded-xl border bg-white p-4", tone === "bad" ? "border-red-200" : "border-stone-200")}>
      <p className="text-xs text-stone-500">{label}</p>
      <p className={cx("mt-1 text-2xl font-semibold", tone === "good" ? "text-emerald-800" : tone === "bad" ? "text-red-700" : "text-stone-900")}>{value}</p>
    </div>
  );
}
