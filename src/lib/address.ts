/** One-line postal address from a customer's address fields. */
export function formatAddress(c: { addressLine?: string | null; city?: string | null; state?: string | null; pincode?: string | null; country?: string | null }): string {
  const cityLine = [c.city, c.state].filter(Boolean).join(", ");
  return [c.addressLine, [cityLine, c.pincode].filter(Boolean).join(" "), c.country].filter(Boolean).join(", ");
}
