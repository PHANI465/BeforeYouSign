import { checkVin } from "../car/vin.ts";
import type { CheckedFacts, Facts } from "./facts.ts";
import { soundsSevere } from "./judge.ts";
import { brandsNamed, readNumber, saysBadTitle, saysUrgent } from "./marks.ts";

/** What a file's own words show about one answer: whether they back it, and why. Null means that these rules can't tell. */
export type Check = { backs: boolean; why: string } | null;
type Fact<Key extends keyof Facts> = CheckedFacts[Key][number];

const line = (quote: string) => quote.replace(/\s+/g, " ").trim();
const yes = (why: string): Check => ({ backs: true, why });
const no = (why: string): Check => ({ backs: false, why });

/** Words that turn a line around, explain it, or leave a box empty. Such a line needs a reader, not a rule. */
const UNSURE = /\b(?:no|not|none|never|without|isn't|wasn't|nor|neither|if|may|might|could|unless|except|until|released|satisfied|paid)\b|[[(] ?[\])]|[☐□]|\?/i;
/** Miles that aren't what the car has driven: until the next service, or that a warranty lasts. */
const OTHER_MILES = /\b(?:due|next|every|within|warranty|coverage|per|ago|since|until|left|remaining|range|interval|new (?:engine|motor|transmission)|months?|mos?)\b/i;
const HARM = /\b(?:accident|collision|collided|crash(?:ed)?|wreck(?:ed)?|damaged?|rear-ended|struck|totall?ed|total loss|air ?bags? deployed)\b/i;
const NEEDS_WORK = /\b(?:recommend(?:ed|s)?|needs?|worn|leak(?:s|ing)?|cracked|failed|failing|broken|replace soon|repair (?:now|today|soon)|must be (?:repaired|replaced)|unsafe)\b/i;
const DONE = /\b(?:replaced|repaired|fixed|installed|completed|performed|corrected|resolved|new)\b/i;
const HOW_BAD: Partial<Record<Fact<"accidents">["severity"], RegExp>> = { minor: /\bminor\b/i, moderate: /\bmoderate\b/i, severe: /\bsevere\b/i };
const NAMED_WARRANTIES: [Fact<"warranty">["kind"], RegExp][] = [
  ["as is", /\bas[- ]is\b/i],
  ["service contract", /\bservice (?:contract|plan)\b/i],
  ["factory warranty", /\b(?:factory|manufacturer['’]?s?|maker['’]?s?) warranty\b/i],
  ["dealer warranty", /\b(?:dealer(?:['’]?s|ship)?|store) warranty\b/i],
];
const WARRANTIES: Record<Fact<"warranty">["kind"], string> = { "as is": "no warranty, as is", "dealer warranty": "a dealer's warranty", "factory warranty": "a factory warranty", "service contract": "a service contract", other: "another warranty" };
const TITLES: Record<Fact<"titles">["kind"], string> = { clean: "a clean title", salvage: "a salvage title", rebuilt: "a rebuilt title", flood: "a flood title", junk: "a junk title", lemon: "a lemon title", "odometer problem": "a wrong or unknown mileage", lien: "an unpaid loan", other: "another mark on the title" };

/** Every number in some words: "3,937 mi" holds 3937, but not 937. */
const numbersIn = (words: string) => (words.match(/\d[\d,]*(?:\.\d+)?\s*(?:k(?![a-z]))?/gi) ?? []).map(readNumber);
const notThere = (number: string) => no(`The words it points to don't have the number ${number} in them.`);

/** The simple rules, one for each thing readers are compared on. They only look at the words that the reader itself points to. */
export const CHECKS: { [Key in "vins" | "mileage" | "titles" | "accidents" | "problems" | "warranty" | "price" | "owners"]: (fact: Fact<Key>) => Check } = {
  vins({ vin, proof }) {
    const check = checkVin(vin);
    if (check.ok && !check.warning) return yes("One digit in a VIN is worked out from the others, and here it's right. That's a good sign that every character was read correctly.");
    // In a photo, only a person can tell a misread VIN from a misprinted one.
    return proof === "picture" ? null : yes(check.ok ? "The file has this VIN." : "The file does have this VIN, but it can't be a real one, so at least one character is wrong. Compare it with the car.");
  },
  mileage({ quote, reading }) {
    const words = line(quote);
    if (!numbersIn(words).includes(reading)) return notThere(reading.toLocaleString("en-US"));
    if (UNSURE.test(words) || OTHER_MILES.test(words)) return null;
    return /\d\s*(?:mi|miles|km|kilomet(?:er|re)s)\b|\b(?:odometer|odo|mileage|miles)\b/i.test(words) ? yes(`The file gives ${reading.toLocaleString("en-US")} as a distance.`) : null;
  },
  titles({ quote, kind }) {
    const words = line(quote);
    const named = brandsNamed(words);
    // A line with three or more names is a list of what could be wrong, not what is.
    const bad = named.length <= 2 && saysBadTitle(words);
    const own = named.find((brand) => brand.kind === kind);
    if (own && bad) return yes(`“${own.words}” is a name for ${TITLES[kind]}.`);
    if (kind === "lien") return !UNSURE.test(words) && /\blien ?holder|\b(?:active|open|first|current) lien|\blien reported/i.test(words) ? yes("The file names a lender that still has a claim on the car.") : null;
    if (kind === "other" || !named[0] || own || !bad) return null;
    return no(`“${named[0].words}” is a name for ${TITLES[named[0].kind]}, not ${TITLES[kind]}.`);
  },
  accidents({ quote, severity }) {
    const words = line(quote);
    if (soundsSevere(words)) return severity === "severe" ? yes("Airbags that went off, or a total loss, mean a severe crash.") : no("Airbags that went off, or a total loss, mean a severe crash.");
    // "Severe damage, vehicle not drivable" still says that there was damage.
    const harm = words.split(/[.,;]/).filter((part) => HARM.test(part) && !UNSURE.test(part)).join(",");
    if (!harm) return null;
    const said = Object.entries(HOW_BAD).filter(([, word]) => word.test(harm)).map(([how]) => how);
    if (said.length > 1) return null;
    if (said[0]) return said[0] === severity ? yes(`The file itself calls it ${severity}.`) : no(`The file itself calls it ${said[0]}.`);
    return severity === "not said" ? yes("The file lists this damage, but doesn't say how bad it was.") : null;
  },
  problems({ quote, what, urgent }) {
    const words = `${line(quote)} ${what}`;
    const soon = saysUrgent(words);
    if (soon !== null) return soon === urgent ? yes(soon ? "The file's own words say to fix it now." : "The file's own words say it can wait.") : no(soon ? "The file's own words say to fix it now." : "The file's own words say it can wait.");
    return !urgent && NEEDS_WORK.test(words) && !UNSURE.test(words) && !DONE.test(words) ? yes("The file says this still needs work.") : null;
  },
  warranty({ quote, kind }) {
    const words = line(quote);
    if (UNSURE.test(words)) return null;
    const named = NAMED_WARRANTIES.filter(([, name]) => name.test(words)).map(([name]) => name);
    if (named.length !== 1) return null;
    return named[0] === kind ? yes(`The file's words mean ${WARRANTIES[kind]}.`) : no(`The file's words mean ${WARRANTIES[named[0]!]}, not ${WARRANTIES[kind]}.`);
  },
  price({ quote, dollars }) {
    const words = line(quote);
    const price = dollars.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
    const numbers = numbersIn(words);
    if (!numbers.includes(Math.round(dollars))) return notThere(price);
    return !UNSURE.test(words) && numbers.length === 1 && /\b(?:asking|price|priced|firm|obo|for sale)\b/i.test(words) ? yes(`The file gives ${price} as the price.`) : null;
  },
  owners({ quote, count }) {
    const words = line(quote);
    if (UNSURE.test(words) || !/\bowners?\b/i.test(words)) return null;
    const numbers = numbersIn(words);
    const said = numbers[0];
    // With a second number on the line, such as a mileage, it isn't certain which one counts the owners. A big one is a year.
    if (numbers.length !== 1 || typeof said !== "number" || said > 20) return null;
    const why = `The file counts ${said} ${said === 1 ? "owner" : "owners"}.`;
    return said === count ? yes(why) : no(why);
  },
};
