import { z } from "zod";

export const FILE_KINDS = ["history report", "inspection", "repair record", "title", "listing", "sale terms", "other", "not about a car"] as const;
export const TITLE_KINDS = ["clean", "salvage", "rebuilt", "flood", "junk", "lemon", "odometer problem", "lien", "other"] as const;
export const PARTS = ["brakes", "engine", "transmission", "electrical", "steering", "suspension", "airbags", "fuel", "body", "lights", "tires", "oil change", "other"] as const;
export const SEVERITIES = ["minor", "moderate", "severe", "not said"] as const;
export const WARRANTY_KINDS = ["as is", "dealer warranty", "factory warranty", "service contract", "other"] as const;
export const CLAIM_SUBJECTS = ["mileage", "accidents", "title", "owners", "service", "condition"] as const;

type Words = readonly [string, ...string[]];

/** Every field is required, and an empty string means "not given": Claude's smaller models limit how many fields may be empty another way. */
const shape = <Choice extends <const T extends Words>(words: T) => z.ZodType<T[number], unknown>>(choice: Choice) => {
  const source = {
    file: z.int().describe("The number of the file this came from"),
    page: z.int().describe("The page it is on, starting at 1"),
    quote: z.string().describe("The exact words in the file that show this, copied character for character, 160 characters at most"),
  };
  const date = z.string().describe("YYYY-MM-DD, or YYYY-MM or YYYY if that is all the file gives, or an empty string if it gives none");
  return z.object({
    files: z.array(z.object({ file: z.int(), kind: choice(FILE_KINDS), problem: z.string().describe("Why some of it couldn't be read, or an empty string") })),
    vins: z.array(z.object({ vin: z.string(), ...source })).describe("Every VIN in every file, once per file, even when they are the same"),
    mileage: z.array(z.object({ date, reading: z.int(), unit: choice(["miles", "km"]), ...source })).describe("Every dated odometer reading. A seller's undated claim goes in claims instead"),
    titles: z.array(z.object({ kind: choice(TITLE_KINDS), date, state: z.string(), ...source })).describe("Every title record, brand, and lien that isn't shown as released"),
    accidents: z.array(z.object({ date, severity: choice(SEVERITIES), what: z.string(), ...source })).describe("Accidents and damage that a record reports, not what a seller says"),
    repairs: z.array(z.object({ date, part: choice(PARTS), what: z.string(), ...source })).describe("Work that was done"),
    problems: z.array(z.object({ part: choice(PARTS), what: z.string(), urgent: z.boolean().describe("True if the file says to fix it now or before driving"), ...source })).describe("Problems that still need work"),
    warranty: z.array(z.object({ kind: choice(WARRANTY_KINDS), what: z.string(), ...source })).describe("Only the options that are ticked or stated as applying"),
    claims: z.array(z.object({ about: choice(CLAIM_SUBJECTS), says: z.string(), ...source })).describe("What the seller or listing says about the car"),
    price: z.array(z.object({ dollars: z.number(), ...source })).describe("The asking price, or an empty list"),
    owners: z.array(z.object({ count: z.int(), ...source })).describe("How many owners a record counts, not what a seller says"),
  });
};

/** What the AI is asked for. */
export const AskedFacts = shape((words) => z.enum(words));
/** How the answer is read. Smaller models can change the capital letters in a choice. */
export const ReadFacts = shape((words) => z.string().toLowerCase().pipe(z.enum(words)));
export type Facts = z.infer<typeof ReadFacts>;

/** "found": the quote is in the file's text. "missing": it isn't. "picture": the file is a photo or scan, so only a person can check. */
export type Proof = "found" | "missing" | "picture";
export type Checked<T> = T & { proof: Proof };
export type CheckedFacts = { [Key in Exclude<keyof Facts, "files">]: Checked<Facts[Key][number]>[] } & {
  files: { file: number; name: string; kind: Facts["files"][number]["kind"]; problem: string }[];
  /** Lines that seem to say the title is bad, which our own reader found nothing in. */
  passedOver?: Checked<{ file: number; page: number; quote: string }>[];
};
