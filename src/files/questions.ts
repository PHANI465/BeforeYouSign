import type { Difference, ReaderId } from "./differ.ts";
import type { Proof } from "./facts.ts";
import type { Source } from "./judge.ts";

/** What another AI is asked about each thing readers can disagree on. */
export const ABOUTS = {
  VIN: "Which of these VINs is printed on the page, character for character?",
  Title: "Does the page say this about this car's own title, now or in the past? It can say several things about a title, and an unpaid loan (lien) is one of them, so look only for the ones below. A title word used for a part, a shop, a rule or a list of what titles can be doesn't count.",
  "Accident or damage": "Does the page report this damage to this car? \"Minor\", \"moderate\" and \"severe\" count only if the page's own words say how bad it was, such as light, cosmetic, heavy, airbags deployed or written off. A repair price or a kind of damage, such as hail, doesn't say it. If the answers differ only in how bad it was and the page doesn't say, answer \"unsure\".",
  "Needs work": "Does the page say something is wrong with the car that still isn't fixed? It counts even if the page doesn't say to fix it, such as a bearing that hums or a light that's dim. Work that was done doesn't count, and neither does a part in good condition. If the answers say \"urgent\" and \"not urgent\": it's urgent only if the page says to fix it now, today or before driving, or that it's unsafe. \"Soon\", \"recommended\" and \"plan to\" aren't urgent.",
  Mileage: "Does the page give this as the car's odometer reading? In a list of dated records, a plain number next to the date is the reading, even without \"miles\" or a heading, and a new car's can be as low as 5. The mileage for the next service isn't a reading.",
  "Owners on record": "How many owners does the page count?",
  Warranty: "Which of these does the page say applies to the sale? One marked no, none, N/A or not offered doesn't apply, and neither does a box that isn't ticked. \"Another warranty\" is one that the page doesn't call the dealer's, the maker's or a service contract.",
  "Asking price": "What does the page say the car is being sold for?",
} as const;
export type About = keyof typeof ABOUTS;

/** The most that one request can hold. */
export const LIMITS = { questions: 8, pages: 8, text: 20_000, picture: 3_000_000 };
/** Which option the page supports, counting from 0. -1 means none of them, and null that it couldn't tell. */
export type SecondAnswer = { option: number | null; quote: string; proof: Proof };

export interface OpenQuestion {
  /** Its place in the list of differences. */
  at: number;
  about: About;
  options: string[];
  /** The words on the page that the readers pointed to. */
  words: string[];
  /** Which readers gave each option. */
  readers: ReaderId[][];
  source: Source;
}

/** What it means when a reader didn't find something. It's always the last answer, because it only makes sense after the others. */
export const NOT_THERE = "None of the above: the page doesn't say so.";

const URGENT = " (urgent)";

/** What's still open after the simple rules, as questions about one page each. The readers aren't named, so none is favoured. */
export function openQuestions(differences: Difference[]): OpenQuestion[] {
  return differences
    .flatMap(({ about, answers, ruling }, at) => {
      const source = answers.find(({ source }) => source)?.source;
      if (ruling || !source || !Object.hasOwn(ABOUTS, about)) return [];
      const options = [...new Set(answers.map(({ says }) => says?.slice(0, 300) ?? NOT_THERE))].sort((a, b) => Number(a === NOT_THERE) - Number(b === NOT_THERE));
      const readers = options.map((option) => answers.filter(({ says }) => (says?.slice(0, 300) ?? NOT_THERE) === option).map(({ reader }) => reader));
      if (options.length < 2) return [];
      const words = [...new Set(answers.flatMap(({ source }) => (source?.quote.trim() ? [source.quote.slice(0, 300)] : [])))];
      const urgent = options.some((option) => option.endsWith(URGENT));
      const clear = options.map((option) => (urgent && option !== NOT_THERE && !option.endsWith(URGENT) ? `${option} (not urgent)` : option));
      return [{ at, about: about as About, options: clear, words, readers, source }];
    })
    .slice(0, LIMITS.questions);
}
