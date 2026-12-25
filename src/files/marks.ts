import { type Facts, FILE_KINDS } from "./facts.ts";
import type { OpenedFile } from "./open.ts";

/** Words our own model marked on a page. The label says what they are, such as "mileage", "titles:salvage" or "problems:brakes:now". */
export interface Mark {
  label: string;
  start: number;
  end: number;
}
export interface MarkedPage {
  file: number;
  page: number;
  text: string;
  kind: string;
  marks: Mark[];
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const FORMS = ["title", "repair record", "inspection"];
const COUNTS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

/** Reads the ways American papers write a date. Anything else gives "", never a guess. */
export function readDate(words: string): string {
  const text = words.trim().toLowerCase();
  const parts =
    /^(?<year>\d{4})-(?<month>\d{1,2})-(?<day>\d{1,2})$/.exec(text) ??
    /^(?<month>\d{1,2})[/.-](?<day>\d{1,2})[/.-](?<year>\d{4}|\d{2})$/.exec(text) ??
    /^(?<month>[a-z]{3,9})\.?\s+(?<day>\d{1,2})(?:st|nd|rd|th)?,?\s+(?<year>\d{4})$/.exec(text) ??
    /^(?<day>\d{1,2})\s+(?<month>[a-z]{3,9})\.?,?\s+(?<year>\d{4})$/.exec(text) ??
    /^(?<month>[a-z]{3,9})\.?,?\s+(?<year>\d{4})$/.exec(text) ??
    /^(?<month>\d{1,2})\/(?<year>\d{4})$/.exec(text) ??
    /^(?<year>(?:19|20)\d{2})$/.exec(text);
  const { year = "", month = "", day = "" } = parts?.groups ?? {};
  if (!year) return "";
  const full = year.length === 2 ? `20${year}` : year;
  if (!month) return full;
  const number = /\d/.test(month) ? Number(month) : MONTHS.indexOf(month.slice(0, 3)) + 1;
  if (number < 1 || number > 12 || Number(day || 1) < 1 || Number(day || 1) > 31) return "";
  return [full, String(number).padStart(2, "0"), ...(day ? [day.padStart(2, "0")] : [])].join("-");
}

/** "14,210 mi", "$8,400.00", "$4.8k" and "138k miles" as whole numbers. */
export function readNumber(words: string): number | null {
  const [, number, thousands] = /(\d[\d,]*(?:\.\d+)?)\s*(k(?![a-z]))?/i.exec(words) ?? [];
  if (!number) return null;
  return Math.round(Number(number.replaceAll(",", "")) * (thousands ? 1000 : 1));
}

const LATER = /\b(?:not|isn't|no) (?:urgent|critical|an emergency|a safety|rush|hurry)|\bnon-?urgent|\bcan wait|\blow priority|\b(?:ok|okay|fine|safe) (?:for now|to drive)|\bcosmetic only|\bdoes not affect safety/i;
const RIGHT_NOW =
  /\bunsafe|\bnot (?:be )?(?:safe|driven|drivable|roadworthy)|\b(?:do not|don't|stop) driv|\bimmediate|\bright (?:away|now)|\bat once|\bas soon as possible|\basap\b|\burgent|\bcritical|\bdangerous|\bsafety (?:risk|item|hazard)|\bbefore (?:it is |it's |any |regular )*(?:driv|use\b)|\b(?:repair|replace|fix) (?:it )?(?:now|today)\b/i;

/** Whether the words themselves say how soon to fix it. If they don't, that's null, and it's up to the model. */
export function saysUrgent(words: string): boolean | null {
  // "Not safe to drive" has "safe to drive" in it, and "not urgent" has "urgent".
  if (/\b(?:not|isn't|un) ?safe to drive/i.test(words)) return true;
  return LATER.test(words) ? false : RIGHT_NOW.test(words) ? true : null;
}

/** On 7,284 papers it had not seen, the model was this unsure of a mark that named a brand 10 times. All 10 marks were right. */
const NAMED_FLOOR = 0.2;
type TitleKind = Facts["titles"][number]["kind"];
/** The names that states and the national title records give to brands, from the Texas DMV's NMVTIS Guide (October 2023), and common ways to write them. */
const BRANDS: [TitleKind, RegExp][] = [
  ["rebuilt", /\b(?:rebuilt|reconstructed|reconditioned|restored|(?:prior|previously) (?:salvage|non-? ?repairable))/i],
  ["junk", /\b(?:junk|non-? ?repairable|scrap|destroyed|destruction|dismantled|crushed|parts only|export only)/i],
  ["flood", /\b(?:flood|salt ?water|water damage)/i],
  ["salvage", /\b(?:salvage|total(?:l?ed| loss)|owner retained)/i],
  ["lemon", /\b(?:lemon|buy-? ?back|warranty return|returned to (?:the )?(?:manufacturer|maker))/i],
  ["odometer problem", /\bnot (?:the )?actual|\bexceeds (?:the )?mechanical|\b(?:odometer|mileage)\b.*\b(?:discrepancy|altered|tamper|rollback|rolled back|replaced|unknown|inconsistent)|\btampering verified|\bTMU\b/i],
  ["other", /\b(?:taxi|police|rental|fleet|gr[ae]y market|replica|theft|exported)\b/i],
];

/** The brands that some words name, and the words that name them. */
export const brandsNamed = (words: string) => BRANDS.flatMap(([kind, name]) => (name.test(words) ? [{ kind, words: name.exec(words)![0] }] : []));
const brandsIn = (words: string) => brandsNamed(words).map(({ kind }) => kind);

/** Whether the model is sure enough of a mark. A bad title is the costliest thing to miss, so a brand's official name counts as proof too. */
export function isSure({ label, sure }: { label: string; sure: number }, words: string, floor: number): boolean {
  if (sure >= floor) return true;
  return sure >= NAMED_FLOOR && label.startsWith("titles:") && !/:(?:clean|lien)$/.test(label) && brandsIn(words.replace(/\s+/g, " ")).length > 0;
}

const BAD = String.raw`(?:salvaged?|rebuilt|reconstructed|junk(?:ed)?|non-? ?repairable|flood(?:ed)?(?! ?light)|water[- ]damaged?|lemon|taxi|theft recovery|recovered theft|bonded|export[- ]only|parts[- ]only|scrap(?:ped)?|branded)`;
/** Ways to say that a car has a bad title, in any sentence. */
const SAYS_BAD = [
  new RegExp(String.raw`\b${BAD}\b[^.;|\n]{0,12}\b(?:title|brand|certificate)\b`, "i"),
  new RegExp(String.raw`\b(?:title|brand(?:ed)?|certificate)\b[^.;|\n]{0,25}\b${BAD}\b`, "i"),
  /\btotal(?:l?ed (?:it|in|by|after|and|out|vehicle|car)| loss\b(?! of))|\b(?:was|been|got|is|declared|reported) (?:a )?(?:total(?:l?ed| loss)|salvaged?|junked|flooded|scrapped)\b/i,
  /\bcertificate of destruction|\bowner[- ]retained|\blemon law(?! fee)|\b(?:manufacturer|factory|dealer) ?buy-? ?back|\bbought back by (?:the )?(?:manufacturer|maker|factory)/i,
  /\bnot (?:the )?actual (?:mileage|miles)|\b(?:mileage|odometer)[^.;|\n]{0,12}\bnot actual|\bexceeds (?:the |its )?mechanical limits|\bin excess of (?:the |its )?mechanical limits|\btrue mileage unknown|\bTMU\b/i,
  /\bodometer\b[^.;|\n]{0,20}\b(?:roll(?:ed)?[- ]?back|tamper\w*|altered|discrepancy)/i,
];
/** The same words, but to say that it doesn't, to explain them, or on a box to tick. */
const SAYS_NOT =
  /\b(?:no|none|never|without|free of|clear of|if|whether|when|may (?:be|have|not|lower|affect)|might|could|should|must|means?|include[sd]?|definitions?|glossary|warning|unless|check(?:ed)?|buyers|dealers|we buy|does|did)\b|\b(?:not|isn't|wasn't|hasn't) (?:a |an |been |have |reported |branded |considered |any )*(?:salvage|rebuilt|junk|flood|lemon|total|brand|non)|\b0 total|\ban? \w+ (?:title|vehicle|car|brand) (?:can|stays|is)\b|^\W*(?:total loss|salvage|rebuilt|junk|flood|lemon|branded)[\w ]*: (?:the|an?)\b|[\[(] ?[\])]|\?/i;

/** Whether a line talks about the car's own title. "Rebuilt engine, clean title" doesn't say the title is rebuilt. */
export const saysBadTitle = (line: string) => SAYS_BAD.some((words) => words.test(line)) && !SAYS_NOT.test(line);

/** Lines that seem to say the car has a bad title, where the model found nothing. A person should read them, but they aren't facts. */
export function passedOver(text: string, marks: Mark[]): string[] {
  // A total loss can also be listed with the accidents.
  const told = marks.filter(({ label }) => /^(?:titles|accidents):/.test(label));
  const lines: string[] = [];
  let start = 0;
  for (const line of text.split("\n")) {
    const end = start + line.length;
    if (line.length <= 400 && saysBadTitle(line) && !told.some((mark) => mark.start < end && start < mark.end)) lines.push(line.replace(/\s+/g, " ").trim());
    start = end + 1;
  }
  return [...new Set(lines)];
}

/** What a brand on a title is. If the words name one, they decide. If they don't, or name the model's choice too, it's up to the model. */
export function brandOf(words: string, choice: TitleKind): TitleKind {
  // "Salvage: none" names a brand to say there isn't one.
  if (choice === "clean" || choice === "lien") return choice;
  const named = brandsIn(words);
  return named.includes(choice) ? choice : (named[0] ?? choice);
}

/** The line around some words, so a person can see where they came from. */
function quoteOf(text: string, { start, end }: Mark): string {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const to = text.indexOf("\n", end);
  const line = text.slice(from, to < 0 ? text.length : to);
  const quote = (line.length <= 160 ? line : text.slice(start, Math.min(end, start + 160))).trim();
  // A new car's "12" miles, alone on its line, could be found anywhere, so it's quoted with the words around it.
  return quote.length >= 3 ? quote : text.slice(Math.max(0, start - 40), end + 40).trim();
}

/** The date that goes with some words: the one on their line, or else the nearest one, counting lines. */
function dateFor(text: string, mark: Mark, dates: Mark[], before: boolean): string {
  const breaks = (from: number, to: number) => text.slice(from, to).split("\n").length - 1;
  let best = "";
  let least = Infinity;
  for (const date of dates) {
    const after = date.start >= mark.end;
    const lines = after ? breaks(mark.end, date.start) : breaks(date.end, mark.start);
    // What happened is written under its date, so a date further down belongs to the next thing.
    if (after && before && lines > 0) continue;
    const far = lines * 10_000 + (after ? date.start - mark.end : mark.start - date.end);
    if (far < least) [best, least] = [readDate(text.slice(date.start, date.end)), far];
  }
  return best;
}

/** Turns marked words into the facts the site works with. It only ever copies words from the page. */
export function factsFrom(pages: MarkedPage[], files: Pick<OpenedFile, "name">[]): Facts {
  const facts: Facts = { files: [], vins: [], mileage: [], titles: [], accidents: [], repairs: [], problems: [], warranty: [], claims: [], price: [], owners: [] };
  files.forEach((_, i) => {
    const first = pages.find(({ file }) => file === i + 1);
    facts.files.push({ file: i + 1, kind: FILE_KINDS.find((kind) => kind === first?.kind) ?? "other", problem: first ? "" : "It's a picture. Our own reader can only read files that hold text." });
  });
  for (const { file, page, text, kind: paper, marks } of pages) {
    const dates = marks.filter(({ label }) => label === "date");
    // A title or a bill with one date is about that day, wherever on the form it's written. A history lists many days.
    const anywhere = dates.length === 1 && FORMS.includes(paper);
    const dated = (mark: Mark) => dateFor(text, mark, dates, !anywhere);
    // In a history, every record is written in the same order. If the first date comes before the first reading, the rest do too.
    const readings = marks.filter(({ label }) => label === "mileage");
    const datesLead = !FORMS.includes(paper) && dates[0] !== undefined && readings[0] !== undefined && dates[0].start < readings[0].start;
    for (const mark of marks) {
      const says = text.slice(mark.start, mark.end).replace(/\s+/g, " ").trim();
      const source = { file, page, quote: quoteOf(text, mark) };
      const [field, about = "", when] = mark.label.split(":");
      const number = readNumber(says);
      // The label comes from the same lists the site uses, which a test checks.
      const kind = about as never;
      if (field === "vins") {
        const vin = says.toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (vin.length === 17) facts.vins.push({ vin, ...source });
      } else if (field === "mileage" && number !== null) {
        facts.mileage.push({ date: dateFor(text, mark, dates, datesLead), reading: number, unit: /km|kilom/i.test(says) ? "km" : "miles", ...source });
      } else if (field === "price" && number !== null) facts.price.push({ dollars: number, ...source });
      else if (field === "owners") {
        const word = COUNTS.findIndex((count) => new RegExp(`\\b${count}\\b`, "i").test(says));
        const count = number ?? word;
        if (count >= 0) facts.owners.push({ count, ...source });
      } else if (field === "titles") facts.titles.push({ kind: brandOf(says, kind), date: dated(mark), state: "", ...source });
      else if (field === "accidents") facts.accidents.push({ severity: kind, date: dated(mark), what: says, ...source });
      else if (field === "repairs") facts.repairs.push({ part: kind, date: dated(mark), what: says, ...source });
      else if (field === "problems") facts.problems.push({ part: kind, urgent: saysUrgent(says) ?? when === "now", what: says, ...source });
      else if (field === "warranty") facts.warranty.push({ kind, what: says, ...source });
      else if (field === "claims") facts.claims.push({ about: kind, says, ...source });
    }
  }
  return facts;
}
