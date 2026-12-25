import type { CheckedFacts, Facts, Proof } from "./facts.ts";
import { isPicture, type OpenedFile } from "./open.ts";

/** Letters and digits only, so line breaks, spacing and table layout don't matter. */
const plain = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The value that has to be in the quote itself, so a real quote can't be attached to a wrong number. */
function valueIn(fact: object): string {
  if ("vin" in fact) return plain(fact.vin as string);
  if ("reading" in fact) return String(fact.reading);
  if ("dollars" in fact) return String(Math.floor(fact.dollars as number));
  return "";
}

/** Some ads write $4,800 as $4.8k. */
const inThousands = (fact: object) => ("dollars" in fact ? plain(`${(fact.dollars as number) / 1000}k`) : null);

/** Looks for each fact's quote in the file it names, and corrects the page. */
export function checkFacts(facts: Facts, files: OpenedFile[]): CheckedFacts {
  // A quote from a table can follow either order, so it may match either one.
  const texts = files.map(({ pages, across = [] }) => [pages, across].map((order) => order.map(plain)));

  const check = <T extends { file: number; page: number; quote: string }>(fact: T): T & { proof: Proof } => {
    const orders = texts[fact.file - 1];
    if (!orders) return { ...fact, proof: "missing" };
    const quote = plain(fact.quote);
    if (quote.length >= 3 && [valueIn(fact), inThousands(fact)].some((value) => value !== null && quote.includes(value))) {
      for (const pages of orders) {
        const page = pages.findIndex((text) => text.includes(quote));
        if (page >= 0) return { ...fact, page: page + 1, proof: "found" };
      }
      // A quote that runs over the end of a page.
      if (orders.some((pages) => pages.every((text) => text !== "") && pages.join("").includes(quote))) return { ...fact, proof: "found" };
    }
    const file = files[fact.file - 1]!;
    const checkable = file.pages[fact.page - 1] === undefined ? !file.pages.some((_, page) => isPicture(file, page)) : !isPicture(file, fact.page - 1);
    return { ...fact, proof: checkable ? "missing" : "picture" };
  };

  return {
    files: files.map(({ name }, i) => {
      const said = facts.files.find(({ file }) => file === i + 1);
      return { file: i + 1, name, kind: said?.kind ?? "other", problem: said?.problem ?? "The AI didn't mention this file." };
    }),
    vins: facts.vins.map(check),
    mileage: facts.mileage.map(check),
    titles: facts.titles.map(check),
    accidents: facts.accidents.map(check),
    repairs: facts.repairs.map(check),
    problems: facts.problems.map(check),
    warranty: facts.warranty.map(check),
    claims: facts.claims.map(check),
    price: facts.price.map(check),
    owners: facts.owners.map(check),
  };
}
