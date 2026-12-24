/** Car and loan words in plain English. `why` says what the word changes for someone about to buy. */
export interface Word {
  word: string;
  means: string;
  why?: string;
}

export const WORDS = {
  vin: { word: "VIN", means: "The car's own 17-character number, like a fingerprint. It's on a small plate at the bottom of the windshield, on the driver's side, and on the car's papers.", why: "It finds the car's recalls and history. If the number on the car and the number on the papers differ, stop and find out why." },
  title: { word: "Title", means: "The government paper that says who owns the car.", why: "The seller's name should be on it. Without it, the car may not become legally yours." },
  "salvage-title": { word: "Salvage title", means: "An insurance company decided the car was too damaged to be worth fixing.", why: "These cars can be hard to insure, register or sell. Many places don't let you drive one until it's repaired and inspected." },
  "rebuilt-title": { word: "Rebuilt title", means: "The car once had a salvage title, and someone repaired it so it could be driven again.", why: "Ask what happened and who fixed it. It's usually worth less than the same car without this mark." },
  lien: { word: "Lien", means: "Someone, usually a bank, is still owed money on this car.", why: "If it isn't paid off, the bank may be able to take the car, even after you've paid the seller." },
  odometer: { word: "Odometer", means: "The part of the dashboard that shows how many miles the car has driven.", why: "Compare it with the papers. The number should only ever go up." },
  recall: { word: "Recall", means: "The car's maker, or the government, found a safety problem in this model, and the maker has to fix it.", why: "A dealer for that make usually fixes it for free, but only if somebody takes the car in." },
  "history-report": { word: "History report", means: "A report on the car's past: owners, titles, reported crashes and miles.", why: "It only shows what somebody reported. A crash nobody reported won't be in it." },
  inspection: { word: "Inspection", means: "A mechanic who doesn't work for the seller checks the car before you pay.", why: "It finds problems a history report can't. Ask for a written list with what each repair would cost." },
  "as-is": { word: "As is", means: "You take the car the way it is. After you pay, repairs are your problem.", why: "Anything the seller promises to fix has to be in writing before you pay." },
  warranty: { word: "Warranty", means: "A written promise to pay for some repairs for a while.", why: "Read which parts it covers, for how long, and what you still pay." },
  "service-contract": { word: "Service contract", means: "Repair cover you pay extra for. It's often called an “extended warranty”.", why: "It's optional. Check what it covers and what it leaves out." },
  "buyers-guide": { word: "Buyers Guide", means: "A form dealers have to put on every used car they sell.", why: "It says whether you get a warranty or the car is sold as is." },
  "private-seller": { word: "Private seller", means: "A person selling their own car, not a business.", why: "You usually get no warranty, so check the car and its papers before you pay." },
  "certified": { word: "Certified pre-owned", means: "A used car that a dealer checked and sells with some warranty. Each maker has its own rules.", why: "Ask for the list of what was checked. An outside mechanic is still a good idea." },
  trim: { word: "Trim", means: "The version of a model, such as basic, sporty or luxury.", why: "Two cars that look alike can have different parts and prices." },
  "out-the-door": { word: "Out-the-door price", means: "Everything you'd pay to drive the car home: price, taxes and fees.", why: "Ask for it in writing. It's the only fair number to compare between sellers." },
  "add-on": { word: "Add-on", means: "Something extra the dealer puts in the deal, such as a repair plan or paint protection.", why: "You can usually say no, and the price of each one should be in writing." },
  "down-payment": { word: "Down payment", means: "The part you pay right away. You borrow the rest.", why: "Paying more now means borrowing less, so the loan costs less." },
  deposit: { word: "Deposit", means: "Part of the price, paid early to hold the car.", why: "Get a signed paper that says when you'd get it back." },
  "wire-transfer": { word: "Wire transfer", means: "Sending money straight from your bank to someone else's.", why: "Once it's sent, you usually can't get it back. Don't wire money to someone you haven't met." },
  apr: { word: "APR", means: "The yearly cost of borrowing, as a percent.", why: "Lower is cheaper. Compare it between loans of the same length." },
  term: { word: "Loan term", means: "How long you'll be paying, usually in months.", why: "A longer loan has smaller payments, but costs more in total." },
  "finance-charge": { word: "Finance charge", means: "The dollars you pay for borrowing, on top of what you borrowed.", why: "It has to be on your loan papers before you sign." },
  lease: { word: "Lease", means: "Paying to use a car for a few years, then giving it back.", why: "You don't own it at the end, and you can be charged for extra miles or damage." },
  "trade-in": { word: "Trade-in", means: "Giving the dealer your old car to lower what you pay.", why: "Ask for its value as its own number, apart from the new car's price." },
  gap: { word: "Gap insurance", means: "Cover for when a car is wrecked or stolen and you owe more on it than your insurance pays.", why: "It's optional, and your own insurer may sell it for less." },
  engine: { word: "Engine", means: "The part that makes the power to move the car.", why: "It's one of the most expensive things to fix." },
  transmission: { word: "Transmission", means: "The gears that carry the engine's power to the wheels.", why: "Slow, rough or jerky gear changes can mean an expensive repair." },
  suspension: { word: "Suspension", means: "The springs and joints that hold the car up and smooth out bumps.", why: "Knocking over bumps or leaning to one side is worth asking a mechanic about." },
  "check-engine": { word: "Check engine light", means: "A yellow, engine-shaped light on the dashboard. The car has found a problem with itself.", why: "It can be small or serious. If it's flashing, stop driving. A mechanic can plug in a reader and see what the car recorded." },
  "timing-belt": { word: "Timing belt", means: "A rubber belt inside some engines that has to be replaced after a set number of miles.", why: "If it breaks, it can ruin the engine. Ask whether this car has one, and when it was last changed." },
  "stability-control": { word: "Stability control", means: "A system that helps keep the car from sliding in a turn." },
  hybrid: { word: "Hybrid", means: "A car with both a gas engine and an electric motor.", why: "Its large battery can be expensive to replace. Ask how old it is." },
  "flood-damage": { word: "Flood damage", means: "The car has been under water, or partly.", why: "Water can cause electrical problems and rust that show up months later." },
  mechanic: { word: "Independent mechanic", means: "A mechanic you choose, with no connection to the seller.", why: "Someone the seller picks may not tell you everything." },
} as const satisfies Record<string, Word>;

export type WordId = keyof typeof WORDS;

/** How each word shows up in a sentence. Words anyone knows, such as "engine", are left out. */
const FORMS: [WordId, string][] = [
  ["salvage-title", "salvage titles?|salvage"], ["rebuilt-title", "rebuilt titles?|rebuilt"], ["service-contract", "service contracts?|extended warrant(?:y|ies)"],
  ["history-report", "(?:vehicle )?history reports?"], ["out-the-door", "out-the-door price"], ["check-engine", "check engine light"], ["stability-control", "stability control"],
  ["finance-charge", "finance charges?"], ["down-payment", "down payments?"], ["timing-belt", "timing belts?"], ["flood-damage", "flood damage"], ["buyers-guide", "buyers guide"],
  ["certified", "certified pre-owned"], ["gap", "gap insurance"], ["term", "loan terms?"], ["trade-in", "trade-ins?"], ["add-on", "add-ons?"], ["vin", "VINs?"], ["title", "titles?"], ["lien", "liens?"],
  ["odometer", "odometers?"], ["recall", "recalls?"], ["as-is", "as is(?= sale|[.”\",]|$)"], ["warranty", "warrant(?:y|ies)"], ["apr", "APR"], ["transmission", "transmissions?"], ["suspension", "suspension"],
];
const ANY_WORD = new RegExp(`\\b(?:${FORMS.map(([, form]) => `(${form})`).join("|")})\\b`, "gi");

/** Splits a sentence so each car word in it can be tapped. Only the first use of a word is marked. */
export function markWords(text: string): (string | { id: WordId; text: string })[] {
  const parts: (string | { id: WordId; text: string })[] = [];
  const used = new Set<WordId>();
  let from = 0;
  for (const match of text.matchAll(ANY_WORD)) {
    const id = FORMS[match.slice(1).findIndex((group) => group !== undefined)]![0];
    if (used.has(id)) continue;
    used.add(id);
    if (match.index > from) parts.push(text.slice(from, match.index));
    parts.push({ id, text: match[0] });
    from = match.index + match[0].length;
  }
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}
