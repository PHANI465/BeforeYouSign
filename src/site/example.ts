import saved from "../../test/readings/troubled.json" with { type: "json" };
import type { CheckedFacts } from "../files/facts.ts";

/** A made-up car in `samples/troubled`, as GPT-5.2 really read it on 2026-12-24. Showing it again costs nothing. */
export const EXAMPLE = { facts: saved as CheckedFacts, vin: "1HGCR2F84DA000001", miles: "118,912" };

/** What its ad says, and the line in its papers that says otherwise. The words are copied from the files, and a test checks that. */
export const AD_AND_PAPERS = [
  { ad: ["Only ", "88k original miles"], paper: "112,930 mi", when: "09/15/2020", where: "State inspection" },
  { ad: ["", "Clean title"], paper: "SALVAGE title issued", when: "12/09/2019", where: "Title record" },
  { ad: ["", "Never been in an accident"], paper: "Airbags deployed. Car towed. Declared a total loss", when: "11/14/2019", where: "Accident record" },
  { ad: ["Super clean ", "one owner car"], paper: "Owners on record: 3", when: null, where: "History report" },
] as const;
