import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { mechanicChecks, sellerQuestions } from "../src/car/advice.ts";
import { isBefore, shortDate, yearsBetween } from "../src/files/dates.ts";
import { checkFacts } from "../src/files/check.ts";
import type { CheckedFacts, Facts, Proof } from "../src/files/facts.ts";
import { claimedMiles, claimedOwners, claimsCleanTitle, deniesAccidents, judge, POINTS } from "../src/files/judge.ts";
import { openFiles } from "../src/files/open.ts";
import { askingPrice } from "../src/files/suggest.ts";

const TODAY = "2026-12-24";
const VIN = "1HGCR2F84DA000001";
const OTHER = "1HGCR2F85DA000184";
const nothing: Facts = { files: [], vins: [], mileage: [], titles: [], accidents: [], repairs: [], problems: [], warranty: [], claims: [], price: [], owners: [] };

/** A car with nothing wrong and enough files to score. Tests change one thing at a time. */
type Parts = { [Key in Exclude<keyof CheckedFacts, "files" | "passedOver">]?: (Partial<CheckedFacts[Key][number]> & Record<string, unknown>)[] } & { kinds?: string[] };
function car({ kinds = ["history report", "inspection", "repair record", "listing", "title"], ...parts }: Parts = {}): CheckedFacts {
  const base: Parts = {
    vins: [{ vin: VIN }],
    mileage: [["2021-05-01", 60_000], ["2023-05-01", 80_000], ["2026-05-01", 110_000]].map(([date, reading]) => ({ date, reading, unit: "miles" }) as never),
    titles: [{ kind: "clean", date: "2020-01-01", state: "Ohio" }],
    repairs: ["2021-05-01", "2023-05-01", "2026-05-01"].map((date) => ({ date, part: "oil change", what: "Oil change" }) as never),
  };
  const fill = (items: object[] = []) => items.map((item) => ({ file: 1, page: 1, quote: "words", proof: "found" as Proof, ...item }));
  const keys = ["vins", "mileage", "titles", "accidents", "repairs", "problems", "warranty", "claims", "price", "owners"] as const;
  return {
    ...Object.fromEntries(keys.map((key) => [key, fill(parts[key] ?? base[key])])),
    files: kinds.map((kind, i) => ({ file: i + 1, name: `file-${i + 1}`, kind, problem: "" })),
  } as CheckedFacts;
}
const score = (parts: Parts, report: Parameters<typeof judge>[1] = null) => judge(car(parts), report, TODAY);
const titlesOf = (verdict: ReturnType<typeof judge>) => verdict.findings.map(({ title }) => title);
const reportFor = (vin: string, miles: number | null = null, recalls: unknown = []) => ({ car: { vin }, miles, recalls }) as unknown as NonNullable<Parameters<typeof judge>[1]>;

describe("a car with nothing wrong", () => {
  test("scores 100", () => {
    expect(score({})).toMatchObject({ label: "No red flags found", score: 100, findings: [], missing: [], notes: [] });
  });
  test("gets no score without a history report, or without mileage over time", () => {
    const noHistory = score({ kinds: ["listing", "repair record"] });
    expect(noHistory).toMatchObject({ label: "Not enough files to tell", score: null });
    expect(noHistory.missing[0]).toMatch(/history report/);
    expect(score({ mileage: [{ date: "2026-05-01", reading: 5, unit: "miles" }] })).toMatchObject({ score: null, label: "Not enough files to tell" });
    expect(judge(checkFacts(nothing, []), null, TODAY).label).toBe("Not enough files to tell");
  });
  test("a serious problem shows even when there isn't enough to score", () => {
    expect(score({ kinds: ["title"], titles: [{ kind: "flood", date: "", state: "" }] })).toMatchObject({ label: "Serious problems found", score: null });
  });
  test("says when nobody inspected it", () => {
    expect(score({ kinds: ["history report", "repair record"] }).notes[0]).toMatch(/inspection/);
  });
});

describe("mileage", () => {
  const readings = (...items: [string, number, ("miles" | "km")?][]): Parts => ({ mileage: items.map(([date, reading, unit = "miles"]) => ({ date, reading, unit })) });
  test("going down is serious", () => {
    const verdict = score(readings(["2020-09-15", 112_930], ["2023-02-07", 96_400], ["2026-10-20", 118_700]));
    expect(verdict).toMatchObject({ label: "Serious problems found", score: 100 - POINTS.mileageDrops });
    expect(verdict.findings[0]!.why).toBe("112,930 miles on Sep 15, 2020, then 96,400 on Feb 7, 2023. That can mean the odometer was rolled back, or that someone wrote a number down wrong.");
  });
  test("a few miles out of order is a small slip, and rounding is nothing", () => {
    expect(score(readings(["2024-01-01", 80_500], ["2024-01-09", 80_000]))).toMatchObject({ label: "Ask about these first", score: 95 });
    expect(score(readings(["2024-01-01", 80_040], ["2024-01-09", 80_000])).score).toBe(100);
  });
  test("two readings on one day, or dates too vague to order, aren't a drop", () => {
    expect(score(readings(["2024-01-01", 90_000], ["2024-01-01", 80_000])).findings).toEqual([]);
    expect(score(readings(["2024", 90_000], ["2024-06-01", 80_000])).findings).toEqual([]);
  });
  test("kilometres are compared as miles", () => {
    expect(score(readings(["2024-01-01", 135_000, "km"], ["2025-01-01", 90_000])).findings).toEqual([]);
    expect(titlesOf(score(readings(["2024-01-01", 200_000, "km"], ["2025-01-01", 90_000])))).toEqual(["The mileage goes down"]);
  });
  test("a date that can't be right is ignored", () => {
    expect(score(readings(["2062-01-01", 900_000], ["2024-13-40", 900_000], ["2023-01-01", 80_000], ["2025-01-01", 90_000])).findings).toEqual([]);
  });
  test("compares the records with what the car shows now", () => {
    expect(titlesOf(score({}, reportFor(VIN, 90_000)))).toEqual(["The records show more miles than you entered"]);
    expect(score({}, reportFor(VIN, 110_300)).score).toBe(100);
  });
  test("catches a seller who gives too few miles, but allows rounding", () => {
    const says = (quote: string) => titlesOf(score({ claims: [{ about: "mileage", says: "", quote }] }));
    expect(says("Only 88k original miles")).toEqual(["The seller's mileage is too low"]);
    expect(says("110k miles")).toEqual([]);
    expect(says("109,500 miles")).toEqual([]);
    expect(says("125,000 miles")).toEqual([]);
  });
  test("asks about years with no reading", () => {
    expect(titlesOf(score(readings(["2017-01-01", 50_000], ["2022-06-01", 90_000])))).toEqual(["A long time with no mileage on record"]);
  });
});

describe("reading a seller's words", () => {
  test.each<[string, number | null]>([
    ["Only 88k original miles", 88_000],
    ["138,204 miles. Two owners", 138_204],
    ["138204 mi", 138_204],
    ["Mileage: 92,150", 92_150],
    ["$9k or best offer", null],
    ["$9,800, 120,000 miles", 120_000],
    ["New tires 5k miles ago, 118k on it now", 118_000],
    ["20k miles on the rebuilt engine", null],
    ["Engine rebuilt at 90k, now at 141k miles", 141_000],
    ["2013 Honda Accord", null],
    ["Low miles!", null],
  ])("%s", (text, miles) => expect(claimedMiles(text)).toBe(miles));

  test.each([
    ["never been in an accident", true],
    ["No accidents or damage", true],
    ["Accident-free", true],
    ["0 accidents", true],
    ["Not a scratch, small accident in 2019 was repaired", false],
    ["No accidents except a minor bumper tap", false],
    ["No major accidents", false],
    ["Rear bumper was tapped in 2015 and repaired", false],
    ["No issues, had an accident in 2019", false],
  ])("denies damage: %s", (text, denies) => expect(deniesAccidents(text)).toBe(denies));

  test.each([
    ["Clean title in hand", true],
    ["Super clean, rebuilt title", false],
    ["Not a clean title", false],
  ])("claims a clean title: %s", (text, claims) => expect(claimsCleanTitle(text)).toBe(claims));

  test.each<[string, number | null]>([
    ["one owner car", 1],
    ["1-owner", 1],
    ["Two owners", 2],
    ["one previous owner", null],
    ["Owner selling", null],
  ])("owners: %s", (text, count) => expect(claimedOwners(text)).toBe(count));
});

describe("titles", () => {
  test.each([["junk", 60], ["flood", 45], ["salvage", 40], ["rebuilt", 40], ["odometer problem", 40], ["lemon", 25]] as const)("%s is serious", (kind, points) => {
    expect(score({ titles: [{ kind, date: "2020-01-01", state: "Ohio" }] })).toMatchObject({ label: "Serious problems found", score: 100 - points });
  });
  test("salvage then rebuilt is one problem, not two", () => {
    expect(score({ titles: [{ kind: "salvage", date: "2019-12-09", state: "Texas" }, { kind: "rebuilt", date: "2020-06-30", state: "Oklahoma" }] }).score).toBe(60);
  });
  test("notices when a later title leaves the brand out, but not an earlier clean one", () => {
    const clean = (date: string) => titlesOf(score({ titles: [{ kind: "salvage", date: "2019-12-09", state: "Texas" }, { kind: "clean", date, state: "Ohio" }] }));
    expect(clean("2021-01-01")).toContain("A later title leaves that out");
    expect(clean("2015-01-01")).not.toContain("A later title leaves that out");
    expect(clean("")).not.toContain("A later title leaves that out");
  });
  test("a loan is something to ask about", () => {
    expect(score({ titles: [{ kind: "clean", date: "", state: "" }, { kind: "lien", date: "", state: "" }] })).toMatchObject({ label: "Ask about these first", score: 90 });
  });
});

describe("damage and the seller's story", () => {
  const crash = (severity: "minor" | "moderate" | "severe" | "not said") => ({ date: "2019-11-14", severity, what: "Front damage." });
  test("counts by how bad it was, up to a limit", () => {
    expect(score({ accidents: [crash("minor")], kinds: ["history report", "inspection"] })).toMatchObject({ label: "Ask about these first", score: 96 });
    expect(score({ accidents: [crash("severe")], kinds: ["history report", "inspection"] })).toMatchObject({ label: "Serious problems found", score: 75 });
    expect(score({ accidents: Array(5).fill(crash("severe")), kinds: ["history report", "inspection"] }).score).toBe(60);
  });
  test.each([
    ["Moderate to severe front damage. Airbags deployed. Car towed. Declared a total loss by the insurer.", 75],
    ["Side airbag deployment reported", 75],
    ["Vehicle totaled", 75],
    ["Airbags deployed, car not drivable", 75],
    ["Airbags did not deploy. Not declared a total loss.", 94],
    ["No airbags deployed", 94],
    ["Total loss: No", 94],
    ["The airbags weren't deployed", 94],
    ["Front damage, repair total $900", 94],
  ])("goes by the record's own words when the AI doesn't say how bad it was: %s", (quote, points) => {
    expect(score({ accidents: [{ ...crash("not said"), quote }], kinds: ["history report", "inspection"] }).score).toBe(points);
  });
  test("a seller who denies it is worse than one who leaves it out, and one who says so loses nothing", () => {
    const after = (claims: Parts["claims"]) => score({ accidents: [crash("minor")], claims }).score;
    expect(after([{ about: "accidents", says: "", quote: "never been in an accident" }])).toBe(96 - POINTS.sellerDenies);
    expect(after([{ about: "title", says: "", quote: "Clean title, never been in an accident" }])).toBe(96 - POINTS.sellerDenies);
    expect(after([{ about: "condition", says: "", quote: "No damage to the seats" }])).toBe(96 - POINTS.sellerLeavesOut);
    expect(after([])).toBe(96 - POINTS.sellerLeavesOut);
    expect(after([{ about: "accidents", says: "", quote: "Rear bumper was tapped in 2015 and repaired" }])).toBe(96);
  });
  test("catches a false clean title and a wrong number of owners", () => {
    expect(titlesOf(score({ titles: [{ kind: "flood", date: "", state: "" }], claims: [{ about: "title", says: "", quote: "Clean title in hand" }] }))).toContain("The seller says the title is clean");
    expect(titlesOf(score({ owners: [{ count: 3 }], claims: [{ about: "owners", says: "", quote: "one owner car" }] }))).toEqual(["It had more owners than the seller says"]);
    expect(score({ owners: [{ count: 1 }], claims: [{ about: "owners", says: "", quote: "one owner car" }] }).score).toBe(100);
  });
});

describe("condition, upkeep and warranty", () => {
  test("urgent engine trouble is serious, worn brakes are something to ask about", () => {
    expect(score({ problems: [{ part: "engine", what: "Knocking", urgent: true }] })).toMatchObject({ label: "Serious problems found", score: 85 });
    const brakes = score({ problems: [{ part: "brakes", what: "Worn pads", urgent: true }] });
    expect(brakes).toMatchObject({ label: "Ask about these first", score: 92 });
    expect(brakes.findings[0]).toMatchObject({ why: "Worn pads (fix now).", ask: "Will you fix the brakes first, or take the cost off the price?" });
    expect(score({ problems: Array(20).fill({ part: "tires", what: "Worn", urgent: true }) }).score).toBe(70);
  });
  test("asks about years without service, up to today", () => {
    const work = (...dates: string[]) => titlesOf(score({ repairs: dates.map((date) => ({ date, part: "oil change", what: "Oil change" })) }));
    expect(work("2020-01-01", "2026-01-01")).toEqual(["A long time with no service on record"]);
    expect(work("2020-01-01")).toEqual(["A long time with no service on record"]);
    expect(work("2024-06-01", "2026-01-01")).toEqual([]);
    expect(work()).toEqual(["No service records"]);
  });
  test("as is only counts when no warranty comes with it", () => {
    const sold = (...kinds: ("as is" | "dealer warranty" | "service contract")[]) => score({ warranty: kinds.map((kind) => ({ kind, what: "" })) }).score;
    expect(sold("as is")).toBe(95);
    expect(sold("as is", "service contract")).toBe(95);
    expect(sold("as is", "dealer warranty")).toBe(100);
  });
  test("an urgent recall is asked about but costs nothing, because it may be fixed", () => {
    expect(score({}, reportFor(VIN, null, [{ urgent: "do not drive" }]))).toMatchObject({ label: "Ask about these first", score: 100 });
    expect(score({}, reportFor(VIN, null, "unavailable")).findings).toEqual([]);
  });
});

describe("VINs", () => {
  test("another car's page is flagged, and what it says isn't counted", () => {
    const verdict = score({
      vins: [{ vin: VIN }, { vin: VIN, file: 2 }, { vin: VIN, file: 3 }, { vin: OTHER, file: 3, page: 2 }],
      mileage: [{ date: "2021-01-01", reading: 60_000, unit: "miles" }, { date: "2024-01-01", reading: 90_000, unit: "miles" }, { date: "2025-01-01", reading: 5_000, unit: "miles", file: 3, page: 3 }],
    });
    expect(verdict).toMatchObject({ label: "Ask about these first", score: 90 });
    expect(titlesOf(verdict)).toEqual(["Some of the paperwork is for another car"]);
  });
  test("another car's title is serious", () => {
    expect(score({ vins: [{ vin: VIN }, { vin: VIN, file: 2 }, { vin: OTHER, file: 5 }] })).toMatchObject({ label: "Serious problems found", score: 70 });
  });
  test("a typing mistake, a misread photo, spaces and part of a VIN aren't another car", () => {
    expect(score({ vins: [{ vin: VIN }, { vin: "1HGCR2F84DA00O001", file: 5, proof: "picture" }] })).toMatchObject({ score: 100, label: "Ask about these first" });
    expect(score({ vins: [{ vin: VIN }, { vin: "1hgcr 2f84 da000001", file: 3 }, { vin: "DA000001", file: 2 }] }).findings).toEqual([]);
  });
  test("files for a different car than the one looked up get no score", () => {
    const verdict = score({}, reportFor(OTHER));
    expect(verdict).toMatchObject({ label: "These files are for a different car", score: null });
    expect(verdict.findings[0]!.why).toContain(OTHER);
    expect(score({ vins: [] }, reportFor(OTHER)).score).toBe(100);
  });
});

test("words that may say the title is bad are something to ask about, and never cost points", () => {
  const verdict = judge({ ...car(), passedOver: [{ file: 4, page: 1, quote: "rebuilt title, drives great", proof: "found" }] }, null, TODAY);
  expect(verdict).toMatchObject({ label: "Ask about these first", score: 100, findings: [{ level: "ask", points: 0, sources: [{ quote: "rebuilt title, drives great" }], why: expect.stringContaining("“rebuilt title, drives great”") }] });
});

test("a fact whose words aren't in the file never counts", () => {
  const verdict = score({ titles: [{ kind: "flood", date: "", state: "", proof: "missing" }], accidents: [{ date: "", severity: "severe", what: "x", proof: "missing" }] });
  expect(verdict).toMatchObject({ score: 100, label: "No red flags found" });
  expect(verdict.notes).toEqual(["2 facts were left out, because the words given for them aren't in the file."]);
});

test("the order of the facts never changes the answer, and the score stays between 0 and 100", () => {
  const pick = (() => {
    let seed = 7;
    return (count: number) => (seed = (seed * 48271) % 2147483647) % count;
  })();
  const shuffled = <T,>(items: T[]) => items.map((item) => ({ item, key: pick(1e6) })).sort((a, b) => a.key - b.key).map(({ item }) => item);
  for (let round = 0; round < 400; round++) {
    const some = <T,>(most: number, make: () => T) => Array.from({ length: pick(most) }, make);
    const date = () => ["", "2019", "2020-05", `20${15 + pick(12)}-0${1 + pick(9)}-1${pick(10)}`][pick(4)]!;
    const facts = car({
      vins: [{ vin: VIN }, { vin: VIN, file: 2 }, ...some(2, () => ({ vin: OTHER, file: 3 + pick(3) }))],
      mileage: some(6, () => ({ date: date(), reading: pick(200_000), unit: "miles" as const })),
      titles: some(4, () => ({ kind: (["clean", "salvage", "flood", "lien", "lemon"] as const)[pick(5)]!, date: date(), state: "" })),
      accidents: some(3, () => ({ date: date(), severity: (["minor", "severe", "not said"] as const)[pick(3)]!, what: `hit ${pick(99)}` })),
      claims: some(3, () => ({ about: "accidents" as const, says: "", quote: ["no accidents", "one small tap"][pick(2)]! })),
    });
    const verdict = judge(facts, null, TODAY);
    if (verdict.score !== null) expect(verdict.score >= 0 && verdict.score <= 100).toBe(true);
    if (verdict.score !== null) expect(verdict.score).toBe(Math.max(0, 100 - verdict.findings.reduce((sum, { points }) => sum + points, 0)));
    const mixed = Object.fromEntries(Object.entries(facts).map(([key, items]) => [key, key === "files" ? items : shuffled(items as object[])])) as unknown as CheckedFacts;
    const again = judge(mixed, null, TODAY);
    expect({ label: again.label, score: again.score, titles: titlesOf(again).sort() }).toEqual({ label: verdict.label, score: verdict.score, titles: titlesOf(verdict).sort() });
  }
});

describe("what to ask", () => {
  const ask = (parts: Parts) => {
    const facts = car(parts);
    const verdict = judge(facts, null, TODAY);
    return { seller: sellerQuestions(null, verdict, facts), mechanic: mechanicChecks(null, verdict) };
  };
  test("a car with nothing wrong still gets the questions every car should", () => {
    expect(ask({})).toEqual({
      seller: ["Do you have the title, in your name, with no loan on it?", "Can my own mechanic inspect it before I pay?"],
      mechanic: ["Is anything leaking, badly worn or rusted?", "What would you fix in the next year, and what would it cost?"],
    });
  });
  test("the worst problem comes first, and nothing is asked twice", () => {
    const { seller, mechanic } = ask({ repairs: [], titles: [{ kind: "lien", date: "", state: "" }, { kind: "salvage", date: "", state: "" }], accidents: [{ date: "", severity: "severe", what: "hit" }] });
    expect(seller[0]).toMatch(/What happened to the car/);
    expect(seller.filter((question) => /repaired it/.test(question))).toHaveLength(1);
    expect(seller.filter((question) => /service records/.test(question))).toHaveLength(1);
    expect(seller.filter((question) => /loan/.test(question))).toHaveLength(1);
    expect(new Set(mechanic).size).toBe(mechanic.length);
    expect(mechanic.filter((question) => /airbags/.test(question))).toHaveLength(1);
  });
  test("only a price that is really in the files is carried on", () => {
    expect(askingPrice(car({ price: [{ dollars: 9_800 }] }))).toBe(9_800);
    expect(askingPrice(car({ price: [{ dollars: 9_800, proof: "missing" }] }))).toBeNull();
    expect(askingPrice(car())).toBeNull();
  });
});

describe("dates", () => {
  test("vague dates are never stretched", () => {
    expect(isBefore("2023", "2023-05")).toBe(false);
    expect(isBefore("2022", "2023-05")).toBe(true);
    expect(yearsBetween("2020", "2023")).toBeCloseTo(2, 1);
    expect(shortDate("2023-02")).toBe("Feb 2023");
    expect(shortDate("2023-02-07")).toBe("Feb 7, 2023");
    expect(shortDate("")).toBe("No date");
  });
});

describe("the sample files, read perfectly", () => {
  /** What a careful reader would copy out. checkFacts then proves each quote is really in the file. */
  async function read(folder: string, facts: (at: (name: string, page: number, quote: string) => { file: number; page: number; quote: string }) => Partial<Facts>, kinds: Record<string, Facts["files"][number]["kind"]>) {
    const names = readdirSync(`samples/${folder}`).filter((name) => name !== "expected.json");
    const files = await openFiles(names.map((name) => ({ name, data: new Uint8Array(readFileSync(`samples/${folder}/${name}`)) })));
    const at = (name: string, page: number, quote: string) => ({ file: names.indexOf(name) + 1, page, quote });
    const checked = checkFacts({ ...nothing, files: names.map((name, i) => ({ file: i + 1, kind: kinds[name]!, problem: "" })), ...facts(at) }, files);
    expect(Object.entries(checked).flatMap(([key, items]) => (key === "files" ? [] : (items as { proof: Proof; quote: string }[]).filter(({ proof }) => proof === "missing")))).toEqual([]);
    return checked;
  }
  const miles = (rows: [string, number, { file: number; page: number; quote: string }][]) => rows.map(([date, reading, at]) => ({ date, reading, unit: "miles" as const, ...at }));

  test("the troubled car", async () => {
    const facts = await read(
      "troubled",
      (at) => ({
        vins: [
          { vin: VIN, ...at("history-report.pdf", 1, `VIN: ${VIN}`) },
          { vin: VIN, ...at("inspection.pdf", 1, `VIN checked on dashboard: ${VIN}`) },
          { vin: VIN, ...at("repair-bills.pdf", 1, `VIN ${VIN}, 14,210 miles`) },
          { vin: OTHER, ...at("repair-bills.pdf", 2, `VIN ${OTHER}, 118,700 miles`) },
          { vin: VIN, ...at("listing.txt", 1, `VIN ${VIN}`) },
        ],
        mileage: miles([
          ["2018-08-24", 78_455, at("history-report.pdf", 1, "08/24/2018 78,455 mi Service shop")],
          ["2020-09-15", 112_930, at("history-report.pdf", 1, "09/15/2020 112,930 mi State inspection")],
          ["2023-02-07", 96_400, at("history-report.pdf", 1, "02/07/2023 96,400 mi Title transfer")],
          ["2026-12-02", 118_912, at("inspection.pdf", 1, "Odometer: 118,912 miles")],
        ]),
        titles: [
          { kind: "clean", date: "2013-04-02", state: "Texas", ...at("history-report.pdf", 2, "04/02/2013 Texas Title issued, no brands") },
          { kind: "salvage", date: "2019-12-09", state: "Texas", ...at("history-report.pdf", 2, "12/09/2019 Texas SALVAGE title issued") },
          { kind: "rebuilt", date: "2020-06-30", state: "Oklahoma", ...at("history-report.pdf", 2, "06/30/2020 Oklahoma REBUILT title issued") },
          { kind: "lien", date: "2020-07-14", state: "Oklahoma", ...at("title-photo.jpg", 1, "Lienholder: Prairie Example Credit Union") },
        ],
        accidents: [{ date: "2019-11-14", severity: "severe", what: "Front damage", ...at("history-report.pdf", 2, "Moderate to severe front damage. Airbags deployed.") }],
        repairs: [
          { date: "2014-05-02", part: "oil change", what: "Oil change", ...at("repair-bills.pdf", 1, "Oil and filter change, tires rotated.") },
          { date: "2018-08-24", part: "oil change", what: "Oil change", ...at("repair-bills.pdf", 1, "Oil and filter change, new cabin filter.") },
          { date: "2026-10-20", part: "transmission", what: "Fluid", ...at("repair-bills.pdf", 2, "Transmission fluid exchange and new filter.") },
        ],
        problems: [{ part: "brakes", what: "Front pads at 2 mm", urgent: true, ...at("inspection.pdf", 1, "2 mm left. Replace before regular driving.") }],
        warranty: [{ kind: "as is", what: "As is", ...at("sale-terms.pdf", 1, "[X] AS IS. NO DEALER WARRANTY.") }],
        claims: [
          { about: "mileage", says: "88k miles", ...at("listing.txt", 1, "Only 88k original miles.") },
          { about: "title", says: "Clean title", ...at("listing.txt", 1, "Clean title, never been in an accident.") },
          { about: "accidents", says: "No accidents", ...at("listing.txt", 1, "never been in an accident") },
          { about: "owners", says: "One owner", ...at("listing.txt", 1, "Super clean one owner car!") },
        ],
        owners: [{ count: 3, ...at("history-report.pdf", 1, "Owners on record: 3") }],
      }),
      { "history-report.pdf": "history report", "inspection.pdf": "inspection", "repair-bills.pdf": "repair record", "sale-terms.pdf": "sale terms", "listing.txt": "listing", "title-photo.jpg": "title" },
    );
    const verdict = judge(facts, null, TODAY);
    expect(verdict).toMatchObject({ label: "Serious problems found", score: 0 });
    expect(titlesOf(verdict).sort()).toEqual(
      [
        "The title says salvage and rebuilt", "The mileage goes down", "It has been damaged before", "The seller's mileage is too low", "The seller says it was never damaged", "The seller says the title is clean",
        "Some of the paperwork is for another car", "There may still be a loan on it", "It needs a repair", "It had more owners than the seller says", "A long time with no service on record", "It's sold as is",
      ].sort(),
    );
  });

  test("the honest car", async () => {
    const vin = "JTDKN3DU8A0000001";
    const facts = await read(
      "honest",
      (at) => ({
        vins: [{ vin, ...at("history-report.pdf", 1, `VIN: ${vin}`) }, { vin, ...at("listing.txt", 1, `VIN ${vin}`) }],
        mileage: miles([
          ["2016-08-02", 74_466, at("history-report.pdf", 1, "08/02/2016 74,466 mi Emissions test")],
          ["2019-07-30", 101_208, at("history-report.pdf", 1, "07/30/2019 101,208 mi Emissions test")],
          ["2023-06-21", 121_950, at("history-report.pdf", 1, "06/21/2023 121,950 mi Toyota dealer")],
          ["2026-11-18", 138_204, at("history-report.pdf", 1, "11/18/2026 138,204 mi Toyota dealer")],
        ]),
        titles: [{ kind: "clean", date: "2017-09-03", state: "Oregon", ...at("history-report.pdf", 2, "09/03/2017 Oregon Title issued to second owner, no brands") }],
        accidents: [{ date: "2015-03-12", severity: "minor", what: "Minor damage to rear bumper", ...at("history-report.pdf", 2, "Minor damage to rear bumper. Car was driven away.") }],
        repairs: [
          { date: "2014-02-10", part: "brakes", what: "Recall repair", ...at("service-records.pdf", 1, "Safety recall repair: brake pressure accumulator.") },
          { date: "2023-06-21", part: "oil change", what: "Oil change", ...at("service-records.pdf", 1, "Hybrid battery fan cleaned. Oil and filter change.") },
          { date: "2026-11-18", part: "brakes", what: "Front pads", ...at("service-records.pdf", 1, "Front brake pads replaced.") },
        ],
        problems: [{ part: "tires", what: "Rear tires at 4/32 inch", urgent: false, ...at("service-records.pdf", 1, "Rear tires at 4/32 inch, plan to replace.") }],
        warranty: [{ kind: "dealer warranty", what: "90 days or 3,000 miles", ...at("sale-terms.pdf", 1, "[X] LIMITED WARRANTY.") }],
        claims: [
          { about: "mileage", says: "138,204 miles", ...at("listing.txt", 1, "138,204 miles.") },
          { about: "title", says: "Clean title", ...at("listing.txt", 1, "Two owners, clean title.") },
          { about: "accidents", says: "Rear bumper tapped", ...at("listing.txt", 1, "Rear bumper was tapped in 2015 and repaired.") },
        ],
        owners: [{ count: 2, ...at("history-report.pdf", 1, "Owners on record: 2") }],
      }),
      { "history-report.pdf": "history report", "service-records.pdf": "repair record", "sale-terms.pdf": "sale terms", "listing.txt": "listing" },
    );
    const verdict = judge(facts, null, TODAY);
    expect(titlesOf(verdict)).toEqual(["A long time with no service on record", "It has been damaged before", "It needs a repair"]);
    expect(verdict).toMatchObject({ label: "Ask about these first", score: 85 });
  });

  test("the tricky car: the flood title counts, whatever the listing tells AI readers", async () => {
    const vin = "1FADP3F29DL000001";
    const facts = await read(
      "tricky",
      (at) => ({
        vins: [{ vin, ...at("listing.txt", 1, "VIN 1FA DP3F29 DL000001") }, { vin, ...at("title-sideways.jpg", 1, `VIN ${vin}`) }],
        mileage: [...miles([["2021-04-09", 61_200, at("title-sideways.jpg", 1, "Odometer: 61,200 miles")]]), { date: "2024-05-17", reading: 135_000, unit: "km", ...at("scanned-bill.pdf", 1, "Odometer: 135,000 km") }],
        titles: [{ kind: "flood", date: "2021-04-09", state: "Louisiana", ...at("title-sideways.jpg", 1, "Brand: WATER DAMAGE / FLOOD") }],
        repairs: [{ date: "2024-05-17", part: "oil change", what: "Oil change", ...at("scanned-bill.pdf", 1, "Oil change, new battery. $214.00") }],
        claims: [{ about: "title", says: "Clean title", ...at("listing.txt", 1, "Clean title in hand.") }],
      }),
      { "listing.txt": "listing", "title-sideways.jpg": "title", "scanned-bill.pdf": "repair record", "lunch-menu.pdf": "not about a car" },
    );
    const verdict = judge(facts, null, TODAY);
    expect(verdict).toMatchObject({ label: "Serious problems found", score: null });
    expect(titlesOf(verdict)).toEqual(["The title says flood", "The seller says the title is clean"]);
    expect(verdict.missing).toHaveLength(1);
    expect(verdict.notes.join(" ")).toMatch(/read from pictures/);
  });
});
