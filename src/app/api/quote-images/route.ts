import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { putFile, storageReady } from "@/lib/storage";

const MAX_BYTES = 2 * 1024 * 1024; // the browser re-encodes to a ≤1200px JPEG first

const fail = (error: string, status = 400) =>
  NextResponse.json({ error }, { status });

/** Upload a product picture for a quotation line. Returns the value to store on the line. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "quotation:edit"))
    return fail("You don't have permission to add pictures.", 403);
  if (!storageReady()) return fail("File storage isn't set up yet.", 503);
  if (
    Number(request.headers.get("content-length") ?? 0) >
    MAX_BYTES + 64 * 1024
  )
    return fail("Picture is larger than 2 MB.", 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("Couldn't read the upload.");
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    return fail("No picture received.");
  if (file.size > MAX_BYTES) return fail("Picture is larger than 2 MB.", 413);

  const b = Buffer.from(await file.arrayBuffer());
  const jpg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b
    .subarray(0, 8)
    .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!jpg && !png) return fail("Use a JPG or PNG photo.", 415);

  const key = `quote-images/${randomUUID()}.${jpg ? "jpg" : "png"}`;
  await putFile(key, b, jpg ? "image/jpeg" : "image/png");
  return NextResponse.json({ value: `upload:${key}` });
}
