import { shortDate } from "./dates.ts";
import type { CheckedFacts } from "./facts.ts";
import type { Source } from "./judge.ts";
import { inMiles } from "./suggest.ts";

/** "free" is the site's own free AI, "own" is the one a visitor pays for with their key, and "ours" is this site's own model. */
export type ReaderId = "free" | "own" | "ours";
export const READER_NAMES: Record<ReaderId, string> = { free: "GPT-5.2", own: "Claude", ours: "Our own reader" };
export interface Reading {
  reader: ReaderId;
  facts: CheckedFacts;
}

/** What each reader says about one thing. `says` is null for a reader that didn't find it. */
export interface Difference {
  about: string;
  answers: { reader: ReaderId; says: string | null; source: Source | null }[];
}

type Item<Key extends Exclude<keyof CheckedFacts, "files" | "passedOver">> = CheckedFacts[Key][number];
interface Rule<T> {
  about: string;
  /** Whether two readers mean the same thing on the page. */
  same: (a: T, b: T) => boolean;
  /** What the reader says about it, in words a person can compare. */
  say: (item: T) => string;
  /** Whether two answers about the same thing agree. If it's left out, they always do. */
  agree?: (a: T, b: T) => boolean;
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** One reader may quote a whole line and another only a few words of it. */
const sameWords = (a: Source, b: Source) => {
  const [one, other] = [plain(a.quote), plain(b.quote)];
  return a.file === b.file && one !== "" && other !== "" && (one.includes(other) || other.includes(one));
};
const cleanVin = ({ vin }: { vin: string }) => plain(vin);
const dollars = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const on = (date: string) => (date ? `, ${shortDate(date)}` : "");
const TITLES = { clean: "Clean title", salvage: "Salvage title", rebuilt: "Rebuilt title", flood: "Flood title", junk: "Junk title", lemon: "Lemon title", "odometer problem": "Odometer problem", lien: "Unpaid loan (lien)", other: "Something else on the title" };
const WARRANTIES = { "as is": "Sold as is", "dealer warranty": "Dealer warranty", "factory warranty": "Factory warranty", "service contract": "Service contract", other: "Another warranty" };

/** The facts that can change the answer. Every repair and every line of an ad would bury them, so those are left out. */
const RULES: { [Key in Exclude<keyof CheckedFacts, "files" | "passedOver">]?: Rule<Item<Key>> } = {
  vins: { about: "VIN", same: (a, b) => cleanVin(a) === cleanVin(b), say: ({ vin }) => vin },
  titles: { about: "Title", same: (a, b) => a.kind === b.kind, say: ({ kind }) => TITLES[kind] },
  accidents: {
    about: "Accident or damage",
    same: (a, b) => sameWords(a, b) || (a.file === b.file && a.date !== "" && a.date === b.date),
    say: ({ what, date, severity }) => `${what.replace(/[.\s]+$/, "")}${on(date)}${severity === "not said" ? "" : ` (${severity})`}`,
    // A reader that couldn't tell how bad it was doesn't contradict one that could.
    agree: (a, b) => a.severity === b.severity || a.severity === "not said" || b.severity === "not said",
  },
  mileage: { about: "Mileage", same: (a, b) => Math.abs(inMiles(a) - inMiles(b)) <= 1, say: (item) => `${inMiles(item).toLocaleString("en-US")} miles${on(item.date)}` },
  problems: {
    about: "Needs work",
    same: (a, b) => sameWords(a, b) || (a.file === b.file && a.part === b.part),
    say: ({ what, urgent }) => `${what.replace(/[.\s]+$/, "")}${urgent ? " (urgent)" : ""}`,
    agree: (a, b) => a.urgent === b.urgent,
  },
  owners: { about: "Owners on record", same: (a, b) => a.count === b.count, say: ({ count }) => String(count) },
  warranty: { about: "Warranty", same: (a, b) => a.kind === b.kind, say: ({ kind }) => WARRANTIES[kind] },
  price: { about: "Asking price", same: (a, b) => a.dollars === b.dollars, say: (item) => dollars(item.dollars) },
};

/** Where readers of the same files disagree. What one of them couldn't see isn't a disagreement, so those are only counted. */
export function differences(readings: Reading[]): { differences: Difference[]; unseen: number } {
  const found: Difference[] = [];
  let unseen = 0;
  if (readings.length < 2) return { differences: found, unseen };
  for (const [key, rule] of Object.entries(RULES) as [Exclude<keyof CheckedFacts, "files" | "passedOver">, Rule<Source>][]) {
    const groups: Map<ReaderId, Source>[] = [];
    for (const { reader, facts } of readings) {
      for (const item of facts[key] as Source[]) {
        // Words that aren't in the file don't count as something the reader found.
        if (item.proof === "missing") continue;
        const group = groups.find((answers) => [...answers.values()].some((other) => rule.same(other, item)));
        if (!group) groups.push(new Map([[reader, item]]));
        else if (!group.has(reader)) group.set(reader, item);
      }
    }
    for (const group of groups) {
      const items = [...group.values()];
      const picture = items.every(({ proof }) => proof === "picture");
      const able = readings.filter(({ reader }) => group.has(reader) || !(picture && reader === "ours"));
      if (able.length < readings.length) unseen++;
      const agreed = items.every((one) => items.every((other) => rule.agree?.(one, other) ?? true));
      if (able.every(({ reader }) => group.has(reader)) && agreed) continue;
      found.push({
        about: rule.about,
        answers: able.map(({ reader }) => {
          const item = group.get(reader) ?? null;
          return { reader, says: item && rule.say(item), source: item && { file: item.file, page: item.page, quote: item.quote, proof: item.proof } };
        }),
      });
    }
  }
  return { differences: found, unseen };
}
