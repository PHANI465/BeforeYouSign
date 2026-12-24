import type { CheckedFacts, Facts, Proof } from "./facts.ts";
import type { OpenedFile } from "./open.ts";

/** Letters and digits only, so line breaks, spacing and table layout don't matter. */
const plain = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The value that has to be in the quote itself, so a real quote can't be attached to a wrong number. */
function valueIn(fact: object): string {
  if ("vin" in fact) return plain(fact.vin as string);
  if ("reading" in fact) return String(fact.reading);
  if ("dollars" in fact) return String(Math.floor(fact.dollars as number));
  return "";
}

/** Looks for each fact's quote in the file it names, and corrects the page. */
export function checkFacts(facts: Facts, files: OpenedFile[]): CheckedFacts {
  const texts = files.map((file) => file.pages.map(plain));

  const check = <T extends { file: number; page: number; quote: string }>(fact: T): T & { proof: Proof } => {
    const pages = texts[fact.file - 1];
    if (!pages) return { ...fact, proof: "missing" };
    const quote = plain(fact.quote);
    const page = quote.length < 3 || !quote.includes(valueIn(fact)) ? -1 : pages.findIndex((text) => text.includes(quote));
    if (page >= 0) return { ...fact, page: page + 1, proof: "found" };
    // A quote that runs over the end of a page.
    if (quote.length >= 3 && quote.includes(valueIn(fact)) && pages.every((text) => text !== "") && pages.join("").includes(quote)) return { ...fact, proof: "found" };
    const named = pages[fact.page - 1];
    return { ...fact, proof: named === "" || (named === undefined && pages.includes("")) ? "picture" : "missing" };
  };

  return {
    files: files.map(({ name }, i) => {
      const said = facts.files.find(({ file }) => file === i + 1);
      return { file: i + 1, name, kind: said?.kind ?? "other", problem: said?.problem ?? "Claude didn't mention this file." };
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
