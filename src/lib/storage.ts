import "server-only";
import path from "node:path";
import { promises as fs, createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { del, get, put } from "@vercel/blob";

/**
 * File storage for uploads (requirement photos, documents, quotation PDFs).
 *
 * Production: a *private* Vercel Blob store (BLOB_READ_WRITE_TOKEN is set when
 * the store is connected to the project). Files are never publicly reachable;
 * they are streamed to signed-in users through /api/files/[id].
 *
 * Anywhere else without a token (local development): files go to ./.uploads (gitignored).
 */
const LOCAL_ROOT = path.join(process.cwd(), ".uploads");

type Driver = "blob" | "local" | null;

function driver(): Driver {
  if (process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  // Vercel's filesystem is read-only and per-instance, so local disk is only for
  // development or a self-hosted server.
  if (!process.env.VERCEL) return "local";
  return null;
}

export function storageReady(): boolean {
  return driver() !== null;
}

function localPath(key: string) {
  const full = path.join(LOCAL_ROOT, key);
  if (!full.startsWith(LOCAL_ROOT + path.sep)) throw new Error("Invalid storage key");
  return full;
}

export async function putFile(key: string, body: Buffer, contentType: string): Promise<void> {
  const d = driver();
  if (d === "blob") {
    await put(key, body, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: false });
  } else if (d === "local") {
    const full = localPath(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, body, { flag: "wx" });
  } else {
    throw new Error("File storage is not configured");
  }
}

export async function getFile(key: string): Promise<ReadableStream<Uint8Array> | null> {
  const d = driver();
  if (d === "blob") {
    const res = await get(key, { access: "private" });
    return res && res.statusCode === 200 ? res.stream : null;
  }
  if (d === "local") {
    try {
      const full = localPath(key);
      await fs.access(full);
      return Readable.toWeb(createReadStream(full)) as ReadableStream<Uint8Array>;
    } catch {
      return null;
    }
  }
  return null;
}

/** Best effort: a missing file is not an error. */
export async function deleteFiles(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const d = driver();
  if (d === "blob") {
    await del(keys);
  } else if (d === "local") {
    await Promise.all(keys.map((k) => fs.rm(localPath(k), { force: true })));
  }
}

// ── Upload rules ────────────────────────────────────────────────────────────

/** Vercel caps request bodies at 4.5 MB; the browser shrinks photos before upload. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/**
 * Allowed upload types. Only these are ever served inline (images, PDF); SVG
 * and HTML are deliberately excluded because they can carry scripts.
 */
export const UPLOAD_TYPES: Record<string, { inline: boolean }> = {
  "image/jpeg": { inline: true },
  "image/png": { inline: true },
  "image/webp": { inline: true },
  "image/gif": { inline: true },
  "image/heic": { inline: false },
  "image/heif": { inline: false },
  "application/pdf": { inline: true },
  "application/msword": { inline: false },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { inline: false },
  "application/vnd.ms-excel": { inline: false },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { inline: false },
  "text/csv": { inline: false },
};

/** Keeps a readable, filesystem- and URL-safe version of the original name. */
export function safeFileName(name: string): string {
  const base = name.normalize("NFKD").replace(/[^\w.\- ]+/g, "").replace(/\s+/g, "-").replace(/^[.-]+/, "");
  return (base || "file").slice(-100);
}
