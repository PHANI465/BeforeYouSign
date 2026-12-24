import type { Offer } from "./cost.ts";
import { KINDS } from "./fields.ts";

/** An offer as typed: every value is the text in its box. */
export interface Draft extends Omit<Offer, "values"> {
  id: number;
  values: Record<string, string>;
}

/** Reads "$1,234.50", "6.9%" or "60 months". Empty is null, and anything unreadable is NaN so it can be pointed out. */
export function readNumber(text: string): number | null {
  const cleaned = text.trim().replace(/^\$\s*/, "").replace(/\s*(%|months?|days?|payments?)$/i, "");
  if (cleaned === "") return null;
  return /^(\d+|\d{1,3}(,\d{3})+)?(\.\d*)?$/.test(cleaned) && /\d/.test(cleaned) ? Number(cleaned.replaceAll(",", "")) : Number.NaN;
}

/** Reads the price another page passed along in the address, like "#price=9800". */
export function priceFrom(hash: string): string | null {
  const price = Number(/^#price=(\d{1,8}(?:\.\d{1,2})?)$/.exec(hash)?.[1] ?? 0);
  return price >= 1 && price <= 1e7 ? price.toLocaleString("en-US") : null;
}

export function toOffer(draft: Draft, position: number): Offer {
  const values = Object.fromEntries(KINDS[draft.kind].fields.map((field) => [field.key, readNumber(draft.values[field.key] ?? "")]));
  return { name: draft.name.trim() || `Offer ${position + 1}`, kind: draft.kind, every: draft.every, keep: draft.keep, values };
}

export function toDraft(offer: Offer, id: number): Draft {
  const values = Object.entries(offer.values).map(([key, value]) => [key, value === null ? "" : value.toLocaleString("en-US")]);
  return { ...offer, id, values: Object.fromEntries(values) };
}
