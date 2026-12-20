import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { MAX_UPLOAD_BYTES, UPLOAD_TYPES, putFile, safeFileName, storageReady } from "@/lib/storage";

const MAX_FILES_PER_SHEET = 40;

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Checks the first bytes match the claimed type for anything we'd show inline. */
function looksLike(type: string, b: Buffer): boolean {
  const ascii = (start: number, end: number) => b.subarray(start, end).toString("latin1");
  switch (type) {
    case "image/jpeg":
      return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case "image/png":
      return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/gif":
      return ascii(0, 4) === "GIF8";
    case "image/webp":
      return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
    case "application/pdf":
      return ascii(0, 5) === "%PDF-";
    default:
      return true; // served as a download only, never rendered by the browser
  }
}

/** Upload one file to a requirement sheet (multipart: file, requirementSheetId). */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "requirement:edit")) return fail("You don't have permission to upload files.", 403);
  if (!storageReady()) return fail("File storage isn't set up yet.", 503);

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_UPLOAD_BYTES + 64 * 1024) return fail("File is larger than 4 MB.", 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("Couldn't read the upload.");
  }
  const file = form.get("file");
  const sheetId = String(form.get("requirementSheetId") ?? "");
  if (!(file instanceof File) || file.size === 0) return fail("No file received.");
  if (file.size > MAX_UPLOAD_BYTES) return fail("File is larger than 4 MB.", 413);

  const type = (file.type || "").toLowerCase();
  if (!UPLOAD_TYPES[type]) return fail("Only photos (JPG, PNG, WebP, HEIC), PDFs, Word, Excel or CSV files can be attached.", 415);

  const sheet = await db.requirementSheet.findUnique({
    where: { id: sheetId },
    select: { id: true, _count: { select: { attachments: true } } },
  });
  if (!sheet) return fail("Requirement sheet not found.", 404);
  if (sheet._count.attachments >= MAX_FILES_PER_SHEET) return fail(`A sheet can hold up to ${MAX_FILES_PER_SHEET} files.`);

  const body = Buffer.from(await file.arrayBuffer());
  if (!looksLike(type, body)) return fail("That file doesn't look like the type it claims to be.", 415);

  const fileName = file.name.slice(0, 200) || "file";
  const storageKey = `requirements/${sheet.id}/${randomUUID()}-${safeFileName(fileName)}`;
  await putFile(storageKey, body, type);

  const attachment = await db.attachment.create({
    data: { storageKey, fileName, mimeType: type, sizeBytes: body.length, requirementSheetId: sheet.id, uploadedById: user.id },
    select: { id: true, fileName: true, mimeType: true, sizeBytes: true },
  });
  return NextResponse.json({ attachment });
}
