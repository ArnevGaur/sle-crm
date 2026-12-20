import type { Currency } from "@/lib/currency";
import type { CompanySettings } from "@/lib/validation";

export type Letterhead = {
  name: string;
  address: string;
  state: string | null;
  taxId: string | null; // GSTIN or TRN
  contact: string;
  bankDetails: string | null;
  defaultTerms: string | null;
};

const join = (parts: (string | null | undefined)[], sep: string) => parts.filter(Boolean).join(sep);

/** The issuing business details for a quotation's currency. UAE fields fall back to the main ones. */
export function letterheadFor(s: CompanySettings, currency: Currency, uaeDefaultTerms: string | null = null): Letterhead {
  if (currency === "AED") {
    return {
      name: s.uaeName ?? s.name,
      address: join([s.uaeAddressLine, s.uaeCity, "United Arab Emirates"], ", "),
      state: null,
      taxId: s.uaeTrn,
      contact: join([s.uaePhone ?? s.phone, s.uaeEmail ?? s.email, s.website], " · "),
      bankDetails: s.uaeBankDetails ?? s.bankDetails,
      defaultTerms: s.uaeTerms ?? uaeDefaultTerms ?? s.defaultTerms,
    };
  }
  return {
    name: s.name,
    address: join([s.addressLine, s.city, s.state, s.pincode], ", "),
    state: s.state,
    taxId: s.gstin,
    contact: join([s.phone, s.email, s.website], " · "),
    bankDetails: s.bankDetails,
    defaultTerms: s.defaultTerms,
  };
}
