import type { Difference, ReaderId } from "./differ.ts";
import type { Proof } from "./facts.ts";
import type { Source } from "./judge.ts";

/** What another AI is asked about each thing readers can disagree on. */
export const ABOUTS = {
  VIN: "Which of these VINs is printed on the page, character for character?",
  Title: "What does the page say about this car's own title? A title word used for a part, a shop, a rule or a list of what titles can be doesn't count.",
  "Accident or damage": "Does the page report this damage to this car, and how bad does it say it was? If it doesn't show how bad, that part is unsure.",
  "Needs work": "Does the page say this still needs work, and does it say to fix it now or before driving? Only that counts as urgent.",
  Mileage: "Does the page give this as the car's odometer reading?",
  "Owners on record": "How many owners does the page count?",
  Warranty: "Which of these does the page say applies to the sale? A box that isn't ticked doesn't apply. \"Another warranty\" is one that the page doesn't call the dealer's, the maker's or a service contract.",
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
  /** Which readers gave each option. */
  readers: ReaderId[][];
  source: Source;
}

const NOT_THERE = "The page doesn't say this.";

/** What's still open after the simple rules, as questions about one page each. The readers aren't named, so none is favoured. */
export function openQuestions(differences: Difference[]): OpenQuestion[] {
  return differences
    .flatMap(({ about, answers, ruling }, at) => {
      const source = answers.find(({ source }) => source)?.source;
      if (ruling || !source || !Object.hasOwn(ABOUTS, about)) return [];
      const options = [...new Set(answers.map(({ says }) => says?.slice(0, 300) ?? NOT_THERE))];
      const readers = options.map((option) => answers.filter(({ says }) => (says?.slice(0, 300) ?? NOT_THERE) === option).map(({ reader }) => reader));
      return options.length < 2 ? [] : [{ at, about: about as About, options, readers, source }];
    })
    .slice(0, LIMITS.questions);
}
