/** What was measured, on what, and what it doesn't show. Update these with the README when a test is run again. */
export const TESTS: { what: string; on: string; result: string }[] = [
  { what: "Finding a car's recalls", on: "471 real cars, checked against the government's full recall file", result: "453 were fully right. 12 missed a recall filed under another name, and for 6 it said it couldn't match the car. It never said “no recalls” when there were some." },
  { what: "Loan and lease costs", on: "The Federal Reserve's own printed rate tables", result: "They match, and they're checked again on every change to the site." },
  { what: "GPT-5.2 reading papers", on: "4 made-up cars, one with a 13-page report", result: "It found every fact on the answer lists and made none up. Four cars are too few to say how often it's right." },
  { what: "The site's own reader", on: "4,887 made-up papers", result: "It found 96% of the facts, and 71% of the papers had no mistake at all. It misses more than the bigger AIs." },
];

export const NOT_TESTED = [
  "Nobody buying a real car has tested the site yet. Made-up buyers played by AI were used to find gaps, which can't show how real people will do.",
  "No real history report, title or repair bill was used in the tests, because there's no open collection of them.",
  "It hasn't been tried with a screen reader by someone who depends on one.",
];
