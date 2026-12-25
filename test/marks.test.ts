import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { checkFacts } from "../src/files/check.ts";
import { brandOf, factsFrom, isSure, type Mark, passedOver, readDate, readNumber, saysUrgent } from "../src/files/marks.ts";
import type { OpenedFile } from "../src/files/open.ts";

const page = (text: string, words: [string, string][], kind = "history report") => {
  let from = 0;
  const marks: Mark[] = words.map(([label, says]) => {
    const start = text.indexOf(says, from);
    expect(start, says).toBeGreaterThanOrEqual(0);
    from = start + says.length;
    return { label, start, end: from };
  });
  return factsFrom([{ file: 1, page: 1, text, kind, marks }], [{ name: "paper.pdf" }]);
};
const asFile = (text: string): OpenedFile => ({ name: "paper.txt", type: "text/plain", data: new Uint8Array(), pages: [text] });

test("dates are read however a paper writes them", () => {
  for (const words of ["02/07/2023", "2/7/23", "2023-02-07", "February 7, 2023", "Feb 7, 2023", "7 Feb 2023", "Feb. 7th, 2023"]) expect(readDate(words), words).toBe("2023-02-07");
  expect(readDate("Mar 2019")).toBe("2019-03");
  expect(readDate("2019")).toBe("2019");
  for (const words of ["13/45/2020", "Friday", "", "Smarch 3, 2020"]) expect(readDate(words), words).toBe("");
});

test("numbers are read however an ad writes them", () => {
  expect(["$8,400.00", "$4.8k", "138,204 mi", "138k miles", "12 km", "low miles"].map(readNumber)).toEqual([8400, 4800, 138204, 138000, 12, null]);
});

describe("which date goes with what", () => {
  test("the one on the same line", () => {
    const facts = page("01/02/2020 10,000 mi Oil service\n03/04/2021 20,000 mi Minor damage", [
      ["date", "01/02/2020"], ["mileage", "10,000 mi"], ["repairs:oil change", "Oil service"], ["date", "03/04/2021"], ["mileage", "20,000 mi"], ["accidents:minor", "Minor damage"],
    ]);
    expect(facts.mileage.map(({ date, reading }) => [date, reading])).toEqual([["2020-01-02", 10000], ["2021-03-04", 20000]]);
    expect(facts.repairs[0]).toMatchObject({ part: "oil change", date: "2020-01-02" });
    expect(facts.accidents[0]).toMatchObject({ severity: "minor", date: "2021-03-04", what: "Minor damage" });
  });
  test("the one at the top of a bill, for all the work on it", () => {
    const facts = page("Date: 5/2/2014\nOdometer: 14,210\nNew battery installed\nFront brake pads replaced", [["date", "5/2/2014"], ["mileage", "14,210"], ["repairs:electrical", "New battery installed"], ["repairs:brakes", "Front brake pads replaced"]]);
    expect([...facts.mileage, ...facts.repairs].map(({ date }) => date)).toEqual(["2014-05-02", "2014-05-02", "2014-05-02"]);
  });
  test("none, when a history's only date is further down", () => {
    expect(page("SALVAGE title issued\nNext record\n01/02/2020", [["titles:salvage", "SALVAGE title issued"], ["date", "01/02/2020"]]).titles[0]!.date).toBe("");
  });
  test("the one above in a history that writes the date first, even when the next record's date is closer", () => {
    const facts = page("1/2/2020\nDayton\nOil change\n10,000 mi\n3/4/2021\nPlano\nInspection\n20,000 mi", [["date", "1/2/2020"], ["mileage", "10,000 mi"], ["date", "3/4/2021"], ["mileage", "20,000 mi"]]);
    expect(facts.mileage.map(({ date }) => date)).toEqual(["2020-01-02", "2021-03-04"]);
  });
  test("the only one on a title, even when it's further down", () => {
    expect(page("BRAND: SALVAGE\nOwner Kim\nISSUED 01/02/2020", [["titles:salvage", "BRAND: SALVAGE"], ["date", "01/02/2020"]], "title").titles[0]!.date).toBe("2020-01-02");
  });
});

test("the urgent ones are told apart, and broken VINs are left out", () => {
  const facts = page("Brake hose leaking, do not drive\nWiper worn\nVIN 1FA DP3F29 DL000001\nVIN 1FADP", [["problems:brakes:now", "Brake hose leaking, do not drive"], ["problems:other", "Wiper worn"], ["vins", "1FA DP3F29 DL000001"], ["vins", "1FADP"]], "inspection");
  expect(facts.problems.map(({ part, urgent }) => [part, urgent])).toEqual([["brakes", true], ["other", false]]);
  expect(facts.vins.map(({ vin }) => vin)).toEqual(["1FADP3F29DL000001"]);
});

test("a new car's few miles, alone on a line, are quoted with the words around them", () => {
  const text = "June 4, 2010\nDealer\n12\nVehicle sold";
  const facts = page(text, [["date", "June 4, 2010"], ["mileage", "12\n"]]);
  expect(checkFacts(facts, [asFile(text)]).mileage[0]).toMatchObject({ reading: 12, date: "2010-06-04", proof: "found" });
  expect(facts.mileage[0]!.quote).toContain("Vehicle sold");
});

test("plain words about how soon to fix something win over the model's guess", () => {
  for (const words of ["Do not drive until repaired", "Not safe to drive", "Vehicle should not be driven", "Replace before regular driving", "UNSAFE", "Needs repair right away", "Critical"]) expect(saysUrgent(words), words).toBe(true);
  for (const words of ["Not urgent", "Can wait", "Not a safety issue", "Low priority", "No rush", "Safe to drive for now"]) expect(saysUrgent(words), words).toBe(false);
  for (const words of ["Brake pads worn to 3 mm", "Check engine light on", "Noise when driving", "Monitor", "Safety belt frayed"]) expect(saysUrgent(words), words).toBeNull();
  const text = "Rear pads worn. Not urgent\nHose cracked. Do not drive\nHorn weak";
  const facts = page(text, [["problems:brakes:now", "Rear pads worn. Not urgent"], ["problems:brakes", "Hose cracked. Do not drive"], ["problems:electrical:now", "Horn weak"]], "inspection");
  expect(facts.problems.map(({ urgent }) => urgent)).toEqual([false, true, true]);
});

test("a picture is listed as something our own reader can't read", () => {
  const facts = factsFrom([], [{ name: "title.jpg" }]);
  expect(facts.files).toEqual([{ file: 1, kind: "other", problem: expect.stringContaining("picture") }]);
});

test("a price in thousands still counts as found in the ad", () => {
  const text = "2015 Honda Fit, asking $4.8k";
  const facts = page(text, [["price", "$4.8k"]], "listing");
  expect(checkFacts(facts, [asFile(text)]).price[0]).toMatchObject({ dollars: 4800, proof: "found" });
  facts.price[0]!.dollars = 5800;
  expect(checkFacts(facts, [asFile(text)]).price[0]!.proof).toBe("missing");
});

test("marks on the made-up papers become the right facts, each found on its page", () => {
  type Value = { part?: string; kind?: string; severity?: string; about?: string; urgent?: boolean; date?: string; reading?: number; unit?: string };
  const papers = readFileSync(new URL("../training/sample.jsonl", import.meta.url), "utf8").trim().split("\n").map((line) => JSON.parse(line)).filter(({ photo }) => !photo);
  for (const { text, kind, facts: made } of papers as { text: string; kind: string; facts: { field: string; value: Value; start: number; end: number }[] }[]) {
    const marks = made.map(({ field, value, start, end }) => ({ start, end, label: typeof value !== "object" || field === "mileage" ? field : `${field}:${value.part ?? value.kind ?? value.severity ?? value.about}${value.urgent ? ":now" : ""}` }));
    const facts = checkFacts(factsFrom([{ file: 1, page: 1, text, kind, marks }], [{ name: "paper" }]), [asFile(text)]);
    expect(facts.files[0]!.kind).toBe(kind);
    // Some papers are cut off before a record's date, and then there's no telling what it was.
    const dates = new Set(made.filter(({ field }) => field === "date").map(({ value }) => value as unknown as string));
    for (const field of ["mileage", "titles", "accidents", "repairs"] as const) {
      const wanted = made.filter((fact) => fact.field === field).map(({ value }) => value.date!);
      expect(facts[field]).toHaveLength(wanted.length);
      wanted.forEach((date, i) => dates.has(date) && expect(facts[field][i]!.date, `${field} in ${text}`).toBe(date));
      expect(facts[field].every(({ proof }) => proof === "found")).toBe(true);
    }
  }
});

describe("what a brand on a title is", () => {
  test("an official name decides, whatever the model chose", () => {
    expect(brandOf("Non-repairable certificate issued", "odometer problem")).toBe("junk");
    expect(brandOf("NONREPAIRABLE", "salvage")).toBe("junk");
    expect(brandOf("EXPORT ONLY VEHICLE", "flood")).toBe("junk");
    expect(brandOf("Prior non-repairable / repaired", "salvage")).toBe("rebuilt");
    expect(brandOf("SALT WATER DAMAGE", "salvage")).toBe("flood");
    expect(brandOf("Totaled", "other")).toBe("salvage");
    expect(brandOf("Manufacturer buy back", "other")).toBe("lemon");
    expect(brandOf("Mileage exceeds mechanical limits", "other")).toBe("odometer problem");
    expect(brandOf("Odometer discrepancy", "other")).toBe("odometer problem");
    expect(brandOf("Prior taxi", "salvage")).toBe("other");
  });
  test("the model decides when the words name its choice too, or name nothing", () => {
    expect(brandOf("Salvage, now rebuilt", "salvage")).toBe("salvage");
    expect(brandOf("Salvage, now rebuilt", "rebuilt")).toBe("rebuilt");
    expect(brandOf("Insurance took ownership", "salvage")).toBe("salvage");
  });
  test("saying there's no brand isn't a brand", () => {
    expect(brandOf("Salvage: none", "clean")).toBe("clean");
    expect(brandOf("Lien, Salvage City Credit Union", "lien")).toBe("lien");
  });
});

describe("how sure the model has to be", () => {
  const sure = (label: string, words: string, chance: number) => isSure({ label, sure: chance }, words, 0.9);
  test("very, for most facts", () => {
    expect(sure("mileage", "41,200", 0.95)).toBe(true);
    expect(sure("mileage", "41,200", 0.6)).toBe(false);
    expect(sure("accidents:severe", "Total loss", 0.6)).toBe(false);
  });
  test("less, when the words name an official brand", () => {
    expect(sure("titles:junk", "Non-repairable\ncertificate issued", 0.3)).toBe(true);
    expect(sure("titles:junk", "Certificate issued", 0.3)).toBe(false);
    expect(sure("titles:junk", "Non-repairable certificate issued", 0.1)).toBe(false);
    expect(sure("titles:clean", "Salvage: none", 0.6)).toBe(false);
  });
});

describe("lines that seem to say the title is bad", () => {
  test.each(["This truck has a rebuilt title, passed inspection in May.", "Certificate of Destruction issued 10/02/2017", "Title says Export Only. Sold to dealer in Laredo.", "car got totaled last year, been repaired since", "Odometer rollback reported by the state on 2/2/2019", "Branded title, that's why it's cheap", "Mileage: TMU"])("points a person at: %s", (line) => {
    expect(passedOver(`2015 Civic\n${line}\nCall me`, [])).toEqual([line]);
  });
  test.each(["Clean title in hand", "No salvage or flood history found", "Never been in a flood, never totaled", "Salvage: No. Rebuilt title: No", "[ ] Not actual mileage", "Rebuilt the transmission at 120,000 miles", "Total loss of coolant found", "A branded title can lower the value of a vehicle.", "Total loss: the insurer decided repairs cost too much.", "Replaced flood light and title frame", "Title fee 33.00 Lemon Law fee 6.00"])("leaves alone: %s", (line) => {
    expect(passedOver(line, [])).toEqual([]);
  });
  test("says nothing about a line the model already explained", () => {
    const text = "Salvage title issued\nRebuilt title issued";
    expect(passedOver(text, [{ label: "titles:salvage", start: 0, end: 13 }])).toEqual(["Rebuilt title issued"]);
  });
});
