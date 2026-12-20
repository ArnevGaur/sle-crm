"use client";

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_EDGE = 2000;
const SHRINKABLE = ["image/jpeg", "image/png", "image/webp"];

/**
 * Phone photos are often 3–8 MB. Re-encode large ones to a ≤2000px JPEG so
 * they fit the 4 MB upload limit and load quickly; small files pass through.
 */
export async function shrinkImage(file: File): Promise<File> {
  if (!SHRINKABLE.includes(file.type) || typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= 1.5 * 1024 * 1024) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.fillStyle = "#fff"; // transparent PNGs get a white background in JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob || blob.size >= file.size) return file;
  const name = file.name.replace(/\.(png|webp|jpe?g)$/i, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
}

/** HEIC from iPhones often arrives with an empty type; infer it from the name. */
function withType(file: File): File {
  if (file.type) return file;
  const ext = file.name.split(".").pop()?.toLowerCase();
  const map: Record<string, string> = { heic: "image/heic", heif: "image/heif", csv: "text/csv", pdf: "application/pdf" };
  return ext && map[ext] ? new File([file], file.name, { type: map[ext] }) : file;
}

export type UploadResult = { ok: true } | { ok: false; error: string };

export async function uploadToSheet(sheetId: string, original: File): Promise<UploadResult> {
  const file = await shrinkImage(withType(original));
  if (file.size > MAX_BYTES) return { ok: false, error: "larger than 4 MB" };
  const body = new FormData();
  body.set("requirementSheetId", sheetId);
  body.set("file", file);
  try {
    const res = await fetch("/api/files", { method: "POST", body });
    if (res.ok) return { ok: true };
    const data = await res.json().catch(() => null);
    return { ok: false, error: data?.error ?? `upload failed (${res.status})` };
  } catch {
    return { ok: false, error: "network error" };
  }
}

export const ACCEPT_FILES =
  "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif,application/pdf,.doc,.docx,.xls,.xlsx,.csv";

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
