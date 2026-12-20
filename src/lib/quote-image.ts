// Pictures on quotation lines and products.
//
// A stored value is either a Shopify CDN URL (product photos from the Shopify
// import) or "upload:quote-images/<uuid>.<ext>" for a photo uploaded in the CRM.
// Only these two shapes are accepted, so the PDF renderer never fetches an
// arbitrary URL.

const SHOPIFY = /^https:\/\/cdn\.shopify\.com\/[\w\-./%]+(\?[\w\-=&.%]*)?$/;
const UPLOAD = /^upload:quote-images\/([0-9a-f-]{36})\.(jpg|png)$/;

export const isShopifyImage = (v: string) => SHOPIFY.test(v) && v.length <= 600;
export const uploadName = (v: string) => {
  const m = UPLOAD.exec(v);
  return m ? `${m[1]}.${m[2]}` : null;
};
export const isImageRef = (v: string) =>
  isShopifyImage(v) || uploadName(v) !== null;

/** A small Shopify rendition, so lists and PDFs don't load full-size photos. */
export function shopifySized(url: string, width: number) {
  const u = new URL(url);
  u.searchParams.set("width", String(width));
  return u.toString();
}

/**
 * Browser URL for a stored image. Uploaded photos are private: staff load them
 * with their session, and the shared customer page passes its quotation token.
 */
export function imageSrc(
  value: string | null | undefined,
  opts: { width?: number; shareToken?: string } = {},
): string | null {
  if (!value) return null;
  if (isShopifyImage(value)) return shopifySized(value, opts.width ?? 400);
  const name = uploadName(value);
  if (!name) return null;
  return `/api/quote-images/${name}${opts.shareToken ? `?q=${encodeURIComponent(opts.shareToken)}` : ""}`;
}
