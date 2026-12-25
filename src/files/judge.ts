import type { CarReport } from "../car/report.ts";
import { checkVin } from "../car/vin.ts";
import { isBefore, isDate, shortDate, yearsBetween } from "./dates.ts";
import type { Checked, CheckedFacts, Proof } from "./facts.ts";
import { inMiles } from "./suggest.ts";

export type Source = { file: number; page: number; quote: string; proof: Proof };

export interface Finding {
  level: "serious" | "ask";
  /** Taken off the score. Nothing is taken off for something that may not apply to this car. */
  points: number;
  title: string;
  why: string;
  sources: Source[];
  /** What to ask the seller. */
  ask: string;
  /** What to have a mechanic check. */
  mechanic?: string;
}

export interface Verdict {
  label: "Serious problems found" | "Ask about these first" | "No red flags found" | "Not enough files to tell" | "These files are for a different car";
  /** Null when the files don't cover enough to score. */
  score: number | null;
  findings: Finding[];
  /** What to add to get a score. */
  missing: string[];
  /** What the score leaves out. */
  notes: string[];
}

/** How many points each problem costs. These are this site's own judgment, not an industry standard. */
export const POINTS = {
  title: { junk: 60, flood: 45, salvage: 40, rebuilt: 40, "odometer problem": 40, lemon: 25, lien: 10, other: 5 },
  brandLeftOut: 15,
  mileageDrops: 35,
  mileageSlips: 5,
  mileageGap: 5,
  sellerMileage: 20,
  accident: { severe: 25, moderate: 12, "not said": 6, minor: 4 },
  mostForAccidents: 40,
  sellerDenies: 20,
  sellerLeavesOut: 5,
  ownerCount: 8,
  otherCar: { official: 30, bill: 10 },
  problem: { majorNow: 15, now: 8, later: 3 },
  mostForProblems: 30,
  serviceGap: 8,
  noService: 5,
  asIs: 5,
} as const;

/** Readings can be a little out of order through rounding or a slow report. */
const SLIP = 100;
const DROP = 1_000;
const SERVICE_GAP_YEARS = 3;
const MILEAGE_GAP_YEARS = 4;
const MAJOR = new Set(["engine", "transmission", "airbags", "steering", "suspension", "fuel"]);

const n = (value: number) => value.toLocaleString("en-US");
const list = (items: string[]) => (items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const unique = <T>(items: T[]) => [...new Set(items)];
const on = (date: string) => (isDate(date) ? (date.length === 10 ? ` on ${shortDate(date)}` : ` in ${shortDate(date)}`) : "");
const lowerFirst = (text: string) => (/^[A-Z][a-z]/.test(text) ? text[0]!.toLowerCase() + text.slice(1) : text).replace(/[.\s]+$/, "");
const upperFirst = (text: string) => (text ? text[0]!.toUpperCase() + text.slice(1) : text);
const sourceOf = ({ file, page, quote, proof }: Source): Source => ({ file, page, quote, proof });
const cleanVin = (vin: string) => vin.toUpperCase().replace(/[^A-Z0-9]/g, "");
const differences = (a: string, b: string) => [...a].filter((letter, i) => letter !== b[i]).length + Math.abs(a.length - b.length);

/** Miles on something else, like "5k miles ago" or "20k on the new engine". */
const OF_SOMETHING_ELSE = /^\s*(?:miles?|mi)?\s*(?:ago|since|left|on (?:the |its )?(?:new|rebuilt|engine|motor|transmission|tires?|brakes?|clutch|battery))\b/i;

/** The miles a seller gives for the car: "88k", "88,000 miles", "138204 mi". When there are several, the highest is the fairest to them. */
export function claimedMiles(text: string): number | null {
  const found = [
    ...[...text.matchAll(/(?<![$\d.,])(\d{1,3}(?:\.\d)?)\s*k\b/gi)].map((match) => ({ match, miles: Math.round(Number(match[1]) * 1000) })),
    ...[...text.matchAll(/(?<![$\d.,])(\d{1,3}(?:,\d{3})+|\d{4,6})(?=\s*(?:[a-z]+\s+){0,2}mi(?:les?)?\b)/gi)].map((match) => ({ match, miles: Number(match[1]!.replaceAll(",", "")) })),
    ...[...text.matchAll(/\bmi(?:les|leage)?\b[\s:]*(?:is |of )?(?<!\$)(\d{1,3}(?:,\d{3})+|\d{4,6})\b/gi)].map((match) => ({ match, miles: Number(match[1]!.replaceAll(",", "")) })),
  ].filter(({ match }) => !OF_SOMETHING_ELSE.test(text.slice(match.index + match[0].length)));
  return found.length > 0 ? Math.max(...found.map(({ miles }) => miles)) : null;
}

const COUNTS: Record<string, number> = { one: 1, single: 1, two: 2, three: 3, four: 4, five: 5 };
export function claimedOwners(text: string): number | null {
  const found = /\b(\d|one|single|two|three|four|five)[\s-]+owners?\b/i.exec(text)?.[1]?.toLowerCase();
  return found ? (COUNTS[found] ?? Number(found)) : null;
}

const HARM = "(?:accidents?|wreck(?:s|ed)?|crash(?:es|ed)?|collisions?|damaged?)";
/** Whether a seller plainly says the car was never damaged. "No accidents except a small one" is not that. */
export const deniesAccidents = (text: string) =>
  new RegExp(`\\b(?:no|never|zero|0|without|not)\\b[^.!?,;]{0,30}\\b${HARM}\\b|\\b(?:accident|damage|wreck|crash)[\\s-]*free\\b`, "i").test(text) && !/\b(?:except|apart from|other than|besides|only|minor|small|major|serious)\b/i.test(text);
export const claimsCleanTitle = (text: string) => /\bclean\b/i.test(text) && !/\b(?:not|isn't|no|without)\b[^.!?]*\bclean\b|\b(?:salvage|rebuilt|branded|flood|lemon|junk)\b/i.test(text);

/** Whether a record's own words describe a severe crash. The AI doesn't always say so, even when the airbags went off. */
export const soundsSevere = (quote: string) =>
  quote.split(/[.,;\n]/).some((part) => /\bair\s?bags?\b.*\bdeploy|\bdeploy.*\bair\s?bags?\b|\btotal(?:ed)? loss\b|\btotall?ed\b/i.test(part) && !/\b(?:no|not|none|never|without)\b|n['’]t\b/i.test(part));

/** Works out which VIN the files are about, and leaves out facts that belong to another car. */
function sortOutVins(facts: CheckedFacts, enteredVin: string | null) {
  const vins = facts.vins.filter(({ proof }) => proof !== "missing").map((fact) => ({ ...fact, vin: cleanVin(fact.vin) }));
  const uses = new Map<string, number>();
  for (const { vin } of vins) if (checkVin(vin).ok) uses.set(vin, (uses.get(vin) ?? 0) + 1);
  const common = [...uses].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  // Part of a VIN, or one that can't be real and is a character or two off, is a mistake rather than another car.
  const mistaken = ({ vin }: { vin: string }, right: string) => vin.length !== 17 || (!checkVin(vin).ok && differences(vin, right) <= 2);
  const same = ({ vin }: { vin: string }, right: string) => right.includes(vin) && vin.length >= 6;
  const entered = enteredVin && vins.some((fact) => same(fact, enteredVin) || mistaken(fact, enteredVin)) ? enteredVin : null;
  const own = entered ?? common;
  const others = own ? vins.filter((fact) => !same(fact, own) && !mistaken(fact, own)) : [];
  const unclear = own ? vins.filter((fact) => !same(fact, own) && mistaken(fact, own)) : [];

  /** A page belongs to the VIN on it, or to the last one before it in the same file. */
  const isOwn = ({ file, page }: { file: number; page: number }) => {
    const before = vins.filter((fact) => fact.file === file && fact.page <= page);
    const nearest = Math.max(...before.map((fact) => fact.page));
    const there = before.filter((fact) => fact.page === nearest);
    return there.length === 0 || there.some((fact) => !others.includes(fact));
  };
  return { own, others, unclear, isOwn, wrongCar: enteredVin !== null && own !== null && entered === null };
}

export function judge(facts: CheckedFacts, report: Pick<CarReport, "car" | "miles" | "recalls"> | null = null, today = new Date().toISOString().slice(0, 10)): Verdict {
  const { own, others, unclear, isOwn, wrongCar } = sortOutVins(facts, report?.car.vin || null);
  const usable = <T extends Checked<{ file: number; page: number; quote: string }>>(items: T[]) => items.filter((item) => item.proof !== "missing" && isOwn(item));
  const kindOf = (file: number) => facts.files[file - 1]?.kind;
  const findings: Finding[] = [];
  const add = (finding: Omit<Finding, "sources"> & { sources: Source[] }) => findings.push({ ...finding, why: upperFirst(finding.why), sources: finding.sources.map(sourceOf) });

  if (wrongCar) {
    const found = facts.vins.filter(({ vin }) => cleanVin(vin) === own);
    return {
      label: "These files are for a different car",
      score: null,
      findings: [
        {
          level: "serious",
          points: 0,
          title: "The VINs don't match",
          why: `You looked up ${report!.car.vin}, but the files are about ${own}.`,
          sources: found.map(sourceOf),
          ask: "Why do these files have a different VIN from the car?",
          mechanic: "Does the VIN on the dashboard match the ones on the door frame and the title?",
        },
      ],
      missing: [],
      notes: [],
    };
  }

  // VINs
  const official = others.filter(({ file }) => ["title", "history report", "inspection"].includes(kindOf(file) ?? ""));
  if (others.length > 0) {
    add({
      level: official.length > 0 ? "serious" : "ask",
      points: official.length > 0 ? POINTS.otherCar.official : POINTS.otherCar.bill,
      title: "Some of the paperwork is for another car",
      why: `Most files are about ${own}, but ${list(unique(others.map(({ file }) => facts.files[file - 1]?.name ?? "one file")))} also shows ${list(unique(others.map(({ vin }) => vin)))}. What those pages say wasn't counted.`,
      sources: others,
      ask: "Why is there paperwork for a different VIN?",
      mechanic: "Does the VIN on the dashboard match the ones on the door frame and the title?",
    });
  }
  if (unclear.length > 0) {
    add({
      level: "ask",
      points: 0,
      title: "One VIN doesn't quite match",
      why: `${facts.files[unclear[0]!.file - 1]?.name ?? "One file"} seems to say ${unclear[0]!.vin}, and the car's VIN is ${own}. It's probably a typing or reading mistake, so nothing was taken off.`,
      sources: unclear,
      ask: "Can I compare the VIN on the car with the one on the title?",
    });
  }

  // Mileage
  const readings = usable(facts.mileage)
    .filter(({ date, reading }) => isDate(date) && !isBefore(today, date) && reading >= 0)
    .map((fact) => ({ ...fact, miles: inMiles(fact) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.miles - b.miles);
  let drop: { from: (typeof readings)[number]; to: (typeof readings)[number]; by: number } | null = null;
  for (const from of readings) {
    for (const to of readings) {
      const by = from.miles - to.miles;
      if (isBefore(from.date, to.date) && by > SLIP && by > (drop?.by ?? 0)) drop = { from, to, by };
    }
  }
  const highest = readings.reduce<(typeof readings)[number] | null>((top, item) => (top && top.miles >= item.miles ? top : item), null);
  const wear = "Does the wear on the seats, pedals and steering wheel fit the mileage, and what mileage is stored in the car's computer?";
  if (drop) {
    const big = drop.by >= DROP;
    add({
      level: big ? "serious" : "ask",
      points: big ? POINTS.mileageDrops : POINTS.mileageSlips,
      title: "The mileage goes down",
      why: `${n(drop.from.miles)} miles${on(drop.from.date)}, then ${n(drop.to.miles)}${on(drop.to.date)}. ${big ? "That can mean the odometer was rolled back, or that someone wrote a number down wrong." : "That is a small slip, so it is probably a mistake in the records."}`,
      sources: [drop.from, drop.to],
      ask: `Why did the mileage go from ${n(drop.from.miles)} to ${n(drop.to.miles)}?`,
      mechanic: wear,
    });
  } else if (highest && report?.miles != null && highest.miles - report.miles >= DROP) {
    add({
      level: "serious",
      points: POINTS.mileageDrops,
      title: "The records show more miles than you entered",
      why: `You entered ${n(report.miles)} miles, but a record shows ${n(highest.miles)}${on(highest.date)}. If ${n(report.miles)} is what the car shows now, the odometer may have been rolled back.`,
      sources: [highest],
      ask: `Why does a record show ${n(highest.miles)} miles?`,
      mechanic: wear,
    });
  }
  const claims = usable(facts.claims).map((claim) => ({ ...claim, text: claim.proof === "found" ? claim.quote : `${claim.quote} ${claim.says}` }));
  const low = claims
    .filter(({ about }) => about === "mileage")
    .map((claim) => ({ claim, miles: claimedMiles(claim.text) }))
    .find(({ miles }) => miles !== null && highest !== null && highest.miles - miles > DROP);
  if (low && highest) {
    add({
      level: "serious",
      points: POINTS.sellerMileage,
      title: "The seller's mileage is too low",
      why: `The seller says ${n(low.miles!)} miles. A record shows ${n(highest.miles)}${on(highest.date)}.`,
      sources: [low.claim, highest],
      ask: `Your listing says ${n(low.miles!)} miles. Why does a record show ${n(highest.miles)}?`,
      mechanic: wear,
    });
  }
  const longest = <T extends { date: string }>(items: T[]) =>
    items.slice(1).reduce<{ from: T; to: T; years: number } | null>((best, to, i) => {
      const years = yearsBetween(items[i]!.date, to.date);
      return years > (best?.years ?? 0) ? { from: items[i]!, to, years } : best;
    }, null);
  const mileageGap = longest(readings);
  if (mileageGap && mileageGap.years > MILEAGE_GAP_YEARS) {
    add({
      level: "ask",
      points: POINTS.mileageGap,
      title: "A long time with no mileage on record",
      why: `Nothing shows the mileage between ${shortDate(mileageGap.from.date)} and ${shortDate(mileageGap.to.date)}. A change could go unnoticed in that time.`,
      sources: [mileageGap.from, mileageGap.to],
      ask: `Do you have anything that shows the mileage between ${shortDate(mileageGap.from.date)} and ${shortDate(mileageGap.to.date)}?`,
    });
  }

  // Title
  const titles = usable(facts.titles);
  const titled = (...kinds: (typeof titles)[number]["kind"][]) => titles.filter(({ kind }) => kinds.includes(kind));
  const where = ({ state, date }: (typeof titles)[number]) => (state || isDate(date) ? ` (${[state, isDate(date) ? shortDate(date) : ""].filter(Boolean).join(", ")})` : "");
  const brand = (kinds: ("junk" | "flood" | "salvage" | "rebuilt" | "odometer problem" | "lemon")[], title: (names: string) => string, why: string, ask: string, mechanic?: string) => {
    const found = titled(...kinds);
    if (found.length === 0) return;
    const names = unique(found.map(({ kind }) => kind));
    add({
      level: "serious",
      points: Math.max(...names.map((kind) => POINTS.title[kind as (typeof kinds)[number]])),
      title: title(list(names)),
      why: `${why} On record: ${list(unique(found.map((item) => `${item.kind}${where(item)}`)))}.`,
      sources: found,
      ask,
      ...(mechanic ? { mechanic } : {}),
    });
  };
  const aboutDamage = "What happened to the car, who repaired it, and can I see photos and receipts?";
  const crashRepair = "Are the frame, airbags and welds sound, and was earlier crash damage repaired properly?";
  brand(["junk", "salvage", "rebuilt"], (names) => `The title says ${names}`, "The car was once damaged so badly that it was written off. That makes it worth less, and harder to insure and sell.", aboutDamage, crashRepair);
  brand(["flood"], () => "The title says flood", "Water can cause electrical faults and rust that show up years later.", "When was the car flooded, how high did the water get, and what was replaced?", "Is there water damage under the carpets, in the wiring or in the airbag connectors?");
  brand(["odometer problem"], () => "The title says the mileage can't be trusted", "A state recorded that the odometer reading isn't the car's real mileage.", "What is the car's real mileage, and how do you know?", wear);
  brand(["lemon"], () => "The title says lemon", "The maker bought it back because of a fault it couldn't fix.", "What was the fault, and what fixed it?", "Has the fault it was bought back for come back?");
  const brands = titled("junk", "salvage", "rebuilt", "flood", "lemon", "odometer problem");
  const hidden = brands.flatMap((branded) => titled("clean").filter((clean) => isDate(branded.date) && isDate(clean.date) && isBefore(branded.date, clean.date)).map((clean) => ({ branded, clean })))[0];
  if (hidden) {
    add({
      level: "serious",
      points: POINTS.brandLeftOut,
      title: "A later title leaves that out",
      why: `The title said ${hidden.branded.kind}${where(hidden.branded)}, but a later one shows nothing${where(hidden.clean)}. Moving a car to another state can hide its past.`,
      sources: [hidden.branded, hidden.clean],
      ask: "Why doesn't the newer title show what the older one did?",
    });
  }
  const liens = titled("lien");
  if (liens.length > 0) {
    add({
      level: "ask",
      points: POINTS.title.lien,
      title: "There may still be a loan on it",
      why: "The records list a lender and don't show that it was paid off. If it wasn't, the lender could take the car, even after you buy it.",
      sources: liens,
      ask: "Can you show a letter from the lender saying the loan is paid off?",
    });
  }
  const otherTitles = titled("other");
  if (otherTitles.length > 0) {
    add({ level: "ask", points: POINTS.title.other, title: "The title has another note on it", why: "It isn't one of the common ones, so ask your state's motor vehicle office what it means.", sources: otherTitles, ask: "What does the note on the title mean?" });
  }

  if (facts.passedOver) {
    add({
      level: "ask",
      points: 0,
      title: "Something here may say the title is bad",
      why: `The files say ${list(facts.passedOver.slice(0, 3).map(({ quote }) => `“${quote.replace(/[.\s]+$/, "")}”`))}. Our own reader wasn't sure what that means, so nothing was taken off the score. Read it yourself.`,
      sources: facts.passedOver,
      ask: "Has this car ever had a salvage, rebuilt, flood, junk or lemon title?",
    });
  }

  // Accidents, and what the seller says about them and the title
  const accidents = usable(facts.accidents).map((accident) => (soundsSevere(accident.quote) ? { ...accident, severity: "severe" as const } : accident));
  if (accidents.length > 0) {
    add({
      level: accidents.some(({ severity }) => severity === "severe") ? "serious" : "ask",
      points: Math.min(POINTS.mostForAccidents, accidents.reduce((sum, { severity }) => sum + POINTS.accident[severity], 0)),
      title: accidents.length === 1 ? "It has been damaged before" : `It has been damaged ${accidents.length} times`,
      why: `${accidents.map(({ date, what }) => `${isDate(date) ? `${shortDate(date)}: ` : ""}${lowerFirst(what)}`).join("; ")}.`,
      sources: accidents,
      ask: aboutDamage,
      mechanic: crashRepair,
    });
    const onDamage = claims.filter(({ about, text }) => about === "accidents" || /accident|wreck|crash|collision/i.test(text));
    const denial = onDamage.find(({ text }) => deniesAccidents(text));
    const listing = facts.files.some(({ kind }) => kind === "listing");
    if (denial) {
      add({ level: "serious", points: POINTS.sellerDenies, title: "The seller says it was never damaged", why: "A record says otherwise.", sources: [denial, accidents[0]!], ask: "Your listing says no accidents. Why does a record show damage?" });
    } else if (listing && onDamage.length === 0) {
      add({ level: "ask", points: POINTS.sellerLeavesOut, title: "The listing doesn't mention the damage", why: "A record shows it, so the seller may not know, or may have left it out.", sources: [accidents[0]!], ask: "Did you know about the damage on its record?" });
    }
  }
  const cleanClaim = claims.find(({ about, text }) => about === "title" && claimsCleanTitle(text));
  if (cleanClaim && brands.length > 0) {
    add({ level: "serious", points: POINTS.sellerDenies, title: "The seller says the title is clean", why: `A record says ${list(unique(brands.map(({ kind }) => kind)))}.`, sources: [cleanClaim, brands[0]!], ask: "Your listing says clean title. Can I see the title itself before we go further?" });
  }
  const owners = usable(facts.owners).reduce<Checked<CheckedFacts["owners"][number]> | null>((most, item) => (most && most.count >= item.count ? most : item), null);
  const fewer = claims.map((claim) => ({ claim, count: claimedOwners(claim.text) })).find(({ count }) => count !== null && owners !== null && count < owners.count);
  if (fewer && owners) {
    add({ level: "ask", points: POINTS.ownerCount, title: "It had more owners than the seller says", why: `The seller says ${fewer.count}. A record counts ${owners.count}.`, sources: [fewer.claim, owners], ask: `Why does a record show ${owners.count} owners?` });
  }

  // Condition and upkeep
  const problems = usable(facts.problems);
  if (problems.length > 0) {
    const parts = list(unique(problems.map(({ part }) => (part === "other" ? "other problems" : part === "oil change" ? "oil" : part))));
    const cost = (item: (typeof problems)[number]) => (item.urgent ? (MAJOR.has(item.part) ? POINTS.problem.majorNow : POINTS.problem.now) : POINTS.problem.later);
    add({
      level: problems.some((item) => item.urgent && MAJOR.has(item.part)) ? "serious" : "ask",
      points: Math.min(POINTS.mostForProblems, problems.reduce((sum, item) => sum + cost(item), 0)),
      title: problems.length === 1 ? "It needs a repair" : `It needs ${problems.length} repairs`,
      why: `${problems.map(({ what, urgent }) => `${lowerFirst(what)}${urgent ? " (fix now)" : ""}`).join("; ")}.`,
      sources: problems,
      ask: `Will you fix the ${parts} first, or take the cost off the price?`,
      mechanic: `What will it cost to fix the ${parts}?`,
    });
  }
  const repairs = usable(facts.repairs);
  const serviced = [...repairs.filter(({ date }) => isDate(date) && !isBefore(today, date)).sort((a, b) => a.date.localeCompare(b.date)), { date: today }];
  const serviceGap = longest(serviced);
  const papers = facts.files.filter(({ kind }) => kind !== "listing" && kind !== "not about a car").length;
  if (serviceGap && serviceGap.years > SERVICE_GAP_YEARS) {
    const since = shortDate(serviceGap.from.date);
    const until = "file" in serviceGap.to ? shortDate(serviceGap.to.date) : null;
    add({
      level: "ask",
      points: POINTS.serviceGap,
      title: "A long time with no service on record",
      why: `The files show no work ${until ? `between ${since} and ${until}` : `since ${since}`}. It may have been done and just not be in these files.`,
      sources: [serviceGap.from, serviceGap.to].filter((item): item is (typeof repairs)[number] => "file" in item),
      ask: `What was done to the car ${until ? `between ${since} and ${until}` : `after ${since}`}, and do you have receipts?`,
      mechanic: "Are there signs that oil changes were skipped?",
    });
  } else if (repairs.length === 0 && papers > 0) {
    add({ level: "ask", points: POINTS.noService, title: "No service records", why: "None of these files show any upkeep.", sources: [], ask: "Can I see the service records?", mechanic: "Are there signs that oil changes were skipped?" });
  }

  // Warranty
  const warranty = usable(facts.warranty);
  const asIs = warranty.filter(({ kind }) => kind === "as is");
  if (asIs.length > 0 && !warranty.some(({ kind }) => kind === "dealer warranty" || kind === "factory warranty")) {
    add({ level: "ask", points: POINTS.asIs, title: "It's sold as is", why: "You would pay for every repair after the sale, whatever the seller tells you now.", sources: asIs, ask: "Will you put any promises about repairs in writing?" });
  }

  // Recalls are listed by model, so one may already be fixed on this car.
  const urgent = Array.isArray(report?.recalls) ? report.recalls.filter((recall) => recall.urgent && !recall.addedPart) : [];
  if (urgent.length > 0) {
    add({
      level: "ask",
      points: 0,
      title: urgent.some((recall) => recall.urgent !== "park outside") ? "This model has a recall that says don't drive it" : "This model has a recall for fire risk",
      why: "It may already be fixed on this car, so nothing was taken off. NHTSA's site can tell you by VIN.",
      sources: [],
      ask: "Can you show that the urgent recall was fixed?",
    });
  }

  findings.sort((a, b) => Number(b.level === "serious") - Number(a.level === "serious") || b.points - a.points);

  const has = (kind: string) => facts.files.some((file) => file.kind === kind);
  const missing: string[] = [];
  if (!has("history report")) missing.push("A vehicle history report. It's the only file here that would list accidents and old titles.");
  if (readings.length < 2) missing.push("The mileage on at least two dates, from repair bills, inspections or a history report.");
  const notes: string[] = [];
  if (!has("inspection")) notes.push("No mechanic's inspection was in these files, so the score says nothing about the car's condition.");
  const dropped = Object.entries(facts).flatMap(([key, items]) => (key === "files" ? [] : (items as Checked<object>[]).filter(({ proof }) => proof === "missing"))).length;
  if (dropped > 0) notes.push(`${dropped === 1 ? "One fact was" : `${dropped} facts were`} left out, because the words given for ${dropped === 1 ? "it aren't" : "them aren't"} in the file.`);
  if (findings.some(({ points, sources }) => points > 0 && sources.some(({ proof }) => proof === "picture"))) notes.push("Some of this was read from pictures. Check those against the paper before you rely on them.");
  const unread = facts.files.filter(({ kind, problem }) => problem && kind !== "not about a car");
  if (unread.length > 0) notes.push(`${list(unread.map(({ name }) => name))} couldn't be fully read.`);

  const enough = missing.length === 0;
  return {
    label: findings.some(({ level }) => level === "serious") ? "Serious problems found" : findings.length > 0 ? "Ask about these first" : enough ? "No red flags found" : "Not enough files to tell",
    score: enough ? Math.max(0, 100 - findings.reduce((sum, { points }) => sum + points, 0)) : null,
    findings,
    missing,
    notes,
  };
}
