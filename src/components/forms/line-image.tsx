"use client";

import { useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { imageSrc } from "@/lib/quote-image";

const MAX_EDGE = 1200;

/** Re-encode any photo to a ≤1200px JPEG: small enough for the PDF, and always a format it can embed. */
async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) =>
    canvas.toBlob(r, "image/jpeg", 0.85),
  );
  if (!blob) throw new Error("encode");
  return blob;
}

/** Picture for one quotation line: shows the current one, lets staff upload or remove it. */
export function LineImage({
  value,
  onChange,
  label,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const src = imageSrc(value, { width: 240 });

  async function upload(file: File) {
    setError(null);
    setBusy(true);
    try {
      let jpeg: Blob;
      try {
        jpeg = await toJpeg(file);
      } catch {
        throw new Error("This photo format can't be read. Use a JPG or PNG");
      }
      const body = new FormData();
      body.set("file", new File([jpeg], "photo.jpg", { type: "image/jpeg" }));
      const res = await fetch("/api/quote-images", { method: "POST", body });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.value)
        throw new Error(data?.error ?? `Upload failed (${res.status})`);
      onChange(data.value);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        aria-label={
          value ? `Replace picture for ${label}` : `Add picture for ${label}`
        }
        className="group relative flex size-24 items-center justify-center overflow-hidden rounded-lg border border-dashed border-stone-300 bg-white text-stone-400 hover:border-stone-400 hover:text-stone-600 disabled:opacity-60"
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- Shopify CDN or private upload behind auth
          <img src={src} alt="" className="size-full object-cover" />
        ) : (
          <span className="flex flex-col items-center gap-1 text-xs">
            <ImagePlus className="size-5" strokeWidth={1.5} aria-hidden />
            {busy ? "Uploading…" : "Add picture"}
          </span>
        )}
        {src && busy && (
          <span className="absolute inset-0 flex items-center justify-center bg-white/70 text-xs text-stone-600">
            Uploading…
          </span>
        )}
      </button>
      {value && !busy && (
        <div className="flex gap-3 text-xs">
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="font-medium text-stone-600 hover:text-stone-900"
          >
            Replace
          </button>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="font-medium text-stone-500 hover:text-red-700"
          >
            Remove
          </button>
        </div>
      )}
      {error && <p className="max-w-40 text-xs text-red-600">{error}</p>}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic"
        hidden
        onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
      />
    </div>
  );
}
