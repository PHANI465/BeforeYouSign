import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { firstSteps, headline, sellerQuestions, troubleTiming, yearComparison } from "../src/car/advice.ts";
import { type ComplaintData, type RecallNames, complaintsFor, PART_NAMES } from "../src/car/complaints.ts";
import { MAKES, modelChoices, pickedModel } from "../src/car/makes.ts";
import { matchingNames, titleCase } from "../src/car/match.ts";
import { plainBody, plainDrive, plainPart } from "../src/car/parts.ts";
import { findRecalls } from "../src/car/nhtsa.ts";
import { type CarReport, lookUpCar, lookUpModel } from "../src/car/report.ts";
import { checkVin } from "../src/car/vin.ts";

const VIN = "1HGCM82633A004352";
const data = JSON.parse(readFileSync("data/complaints.json", "utf8")) as ComplaintData;

describe("checking a VIN", () => {
  test("accepts a real one, however it is typed", () => {
    expect(checkVin(" 1hgcm826-33a 004352 ")).toEqual({ ok: true, vin: VIN, warning: null });
    expect(checkVin("11111111111111111")).toMatchObject({ ok: true });
  });
  test("catches every single-character typo in a US VIN's digits", () => {
    for (let i = 0; i < 17; i++) {
      if (i === 8 || !/\d/.test(VIN[i]!)) continue;
      const typo = VIN.slice(0, i) + ((Number(VIN[i]) + 1) % 10) + VIN.slice(i + 1);
      // Outside North America the check isn't required, so those only get a warning.
      const result = checkVin(typo);
      expect(result.ok === false || result.warning !== null, typo).toBe(true);
    }
  });
  test.each([
    ["", /Enter/],
    ["1HGCM82633A00435", /17 characters, and this has 16/],
    ["1HGCM82633AO04352", /never use the letters/],
    ["1HGCM82633A00435!", /only has letters and numbers/],
  ])("explains what is wrong with %j", (text, problem) => expect(checkVin(text)).toMatchObject({ ok: false, problem: expect.stringMatching(problem) }));
  test("only warns about cars built for other countries", () => expect(checkVin("WVWZZZ1JZXW000001")).toMatchObject({ ok: true, warning: expect.any(String) }));
});

describe("matching the decoder's names to NHTSA's lists", () => {
  // Decoder output and list names taken from real complaint records.
  test.each([
    [{ model: "Accord", series: "", trim: "EX-V6" }, ["ACCORD", "ACCORD CROSSTOUR", "CIVIC"], ["ACCORD"]],
    [{ model: "Silverado", series: "1/2 Ton", trim: "LS" }, ["SILVERADO 1500", "SILVERADO 2500"], ["SILVERADO 1500"]],
    [{ model: "F-350", series: "Super Duty - Single Rear Wheel", trim: "" }, ["F-150", "F-350 SD"], ["F-350 SD"]],
    [{ model: "C-Class", series: "", trim: "C300 4 MATIC" }, ["C CLASS", "C300", "C350"], ["C CLASS", "C300"]],
    [{ model: "GLE-Class", series: "", trim: "GLE450-4M" }, ["GLE 350", "GLE 450"], ["GLE 450"]],
    [{ model: "Caravan/Grand Caravan", series: "", trim: "SXT" }, ["CARAVAN", "GRAND CARAVAN", "CHARGER"], ["CARAVAN", "GRAND CARAVAN"]],
    [{ model: "Camry", series: "", trim: "", electrification: "Strong HEV (Hybrid Electric Vehicle)" }, ["CAMRY", "CAMRY HYBRID"], ["CAMRY", "CAMRY HYBRID"]],
    [{ model: "Corolla", series: "ZRE212L", trim: "SE", body: "Hatchback/Liftback/Notchback" }, ["COROLLA", "COROLLA HATCHBACK", "COROLLA IM"], ["COROLLA", "COROLLA HATCHBACK"]],
    [{ model: "S-10 Pickup", series: "", trim: "" }, ["S10", "S10 BLAZER"], ["S10"]],
    [{ model: "Civic", series: "", trim: "Si" }, ["CIVIC", "CIVIC HYBRID", "CIVIC SI"], ["CIVIC", "CIVIC SI"]],
  ])("%j", (car, listed, expected) => expect(matchingNames(car, listed)).toEqual(expected));

  test("returns nothing rather than a different model", () => {
    expect(matchingNames({ model: "Corvette", series: "", trim: "" }, ["CORSICA", "CAMARO"])).toEqual([]);
    expect(matchingNames({ model: "CX-90", series: "", trim: "" }, ["CX-9", "CX-5"])).toEqual([]);
    expect(matchingNames({ model: "", series: "1500", trim: "" }, ["1500"])).toEqual([]);
  });
});

describe("owner complaints", () => {
  const accord = { make: "HONDA", model: "Accord", series: "", trim: "EX-V6", year: 2003 };
  test("the 2003 Accord's known transmission trouble stands out, at the mileage it happened", () => {
    const report = complaintsFor(data, accord, 140_000)!;
    expect(report.parts[0]).toMatchObject({ part: "transmission", usual: { from: 75_000, to: 125_000 } });
    expect(report.total).toBeGreaterThan(1_500);
  });
  test("fewer complaints are still ahead as mileage rises", () => {
    const ahead = [0, 60_000, 110_000, 180_000].map((miles) => complaintsFor(data, accord, miles)!.parts[0]!.stillAhead!);
    expect(ahead).toEqual([...ahead].sort((a, b) => b - a));
    expect(ahead[0]).toBe(complaintsFor(data, accord, 0)!.parts[0]!.withMileage);
  });
  test("says nothing about a car it has no data for", () => {
    expect(complaintsFor(data, { ...accord, make: "NOSUCH" }, null)).toBeNull();
    expect(complaintsFor(data, { ...accord, year: 1950 }, null)).toBeNull();
  });
  test("every part in the data has a name, and mileage counts never exceed the total", () => {
    for (const models of Object.values(data.makes))
      for (const { years } of Object.values(models))
        for (const [total, parts] of Object.values(years))
          for (const [part, [count, ...bands]] of Object.entries(parts)) {
            if (!PART_NAMES[part] || count! > total || bands.length !== 9 || bands.reduce((a, b) => a + b, 0) > count!) throw new Error(`${part} ${total} ${count} ${bands}`);
          }
  });
});

/** Answers like NHTSA's, cut down to the fields the site reads. */
const recall = (NHTSACampaignNumber: string, more = {}) => ({
  NHTSACampaignNumber, ReportReceivedDate: "27/06/2019", Component: "AIR BAGS", Summary: "s", Consequence: "c", Remedy: "r", parkIt: false, parkOutSide: false, ...more,
});
const answers: Record<string, unknown> = {
  DecodeVinValues: { Results: [{ ModelYear: "2003", Make: "HONDA", Model: "Accord", Trim: "EX-V6", Series: "", Doors: "2", DriveType: "", DisplacementL: "2.998832712", EngineCylinders: "6", PlantCity: "MARYSVILLE", PlantState: "OHIO", PlantCountry: "UNITED STATES (USA)" }] },
  "products/vehicle/models": { results: [{ model: "ACCORD" }, { model: "ACCORD" }, { model: "CIVIC" }] },
  recallsByVehicle: { results: [recall("04V176000"), recall("19V499000"), recall("19V499000"), recall("20V999000", { parkOutSide: true, ReportReceivedDate: "01/02/2004" }), recall("19E068000")] },
  "model/ACCORD": { Results: [{ VehicleId: 4738, VehicleDescription: "2003 Honda Accord 4-DR." }, { VehicleId: 4739, VehicleDescription: "2003 Honda Accord 2-DR. w/SAB" }] },
  "VehicleId/4739": { Results: [{ OverallRating: "Not Rated", OverallFrontCrashRating: "Not Rated", FrontCrashDriversideRating: "5", OverallSideCrashRating: "Not Rated", SideCrashDriversideRating: "Not Rated", RolloverRating: "Not Rated", RolloverRating2: "4" }] },
  "make/HONDA": { Results: [{ Model: "ACCORD" }] },
};
function nhtsa(changes: Record<string, unknown> = {}) {
  vi.stubGlobal("fetch", async (url: string) => {
    const [, body] = [...Object.entries(changes), ...Object.entries(answers)].find(([part]) => url.includes(part))!;
    if (body instanceof Error) throw body;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status: body === "" ? 503 : 200 });
  });
}
async function report(changes?: Record<string, unknown>, from = data): Promise<CarReport> {
  nhtsa(changes);
  const result = await lookUpCar(VIN, 140_000, from);
  if (!result.ok) throw new Error(result.problem);
  return result.report;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("looking up a car", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

  test("decodes it, and puts urgent recalls first without repeats", async () => {
    const { car, recalls } = await report();
    expect(car).toMatchObject({ year: 2003, engine: "3.0 L, 6 cylinders", builtIn: "Marysville, Ohio, United States" });
    expect(recalls).toMatchObject([{ campaign: "20V999000", urgent: "park outside", date: "2004-02-01" }, { campaign: "04V176000" }, { campaign: "19V499000" }, { campaign: "19E068000", addedPart: true }]);
  });

  test("aftermarket parts don't count as the car's recalls", async () => {
    expect(headline(await report())).toBe("Ask about 3 recalls and the transmission.");
  });

  test("reads the older style of crash rating from the right version", async () => {
    expect((await report()).rating).toEqual({ testedAs: "2003 Honda Accord 2-DR. w/SAB", overall: null, front: 5, side: null, rollover: 4, olderTest: true });
  });

  test("never turns a failed lookup into 'no recalls'", async () => {
    for (const failure of [new Error("offline"), "", { error: "changed" }]) {
      const failed = await report({ recallsByVehicle: failure });
      expect(failed.recalls).toBe("unavailable");
      expect(headline(failed)).toMatch(/isn't answering/);
      expect(sellerQuestions(failed, null, null)[0]).toMatch(/NHTSA's site/);
    }
  });

  test("never keeps an answer that contains the VIN", async () => {
    nhtsa();
    const stub = globalThis.fetch as (url: string) => Promise<Response>;
    const asked: [string, RequestInit & { next?: unknown }][] = [];
    vi.stubGlobal("fetch", (url: string, options: RequestInit) => (asked.push([url, options]), stub(url)));
    await lookUpCar(VIN, null, data);
    const withVin = asked.filter(([url]) => url.includes(VIN));
    expect(withVin).toHaveLength(1);
    expect(withVin[0]![1]).toMatchObject({ cache: "no-store" });
    expect(withVin[0]![1].next).toBeUndefined();
  });

  test("asks NHTSA for its whole model list, not just the first page", async () => {
    nhtsa();
    const stub = globalThis.fetch;
    const asked: string[] = [];
    vi.stubGlobal("fetch", (url: string) => (asked.push(url), stub(url)));
    await lookUpCar(VIN, null, data);
    const lists = asked.filter((url) => url.includes("products/vehicle/models"));
    expect(lists.length).toBeGreaterThan(0);
    for (const url of lists) expect(new URL(url).searchParams.get("max")).toBe("1000");
  });

  test("never turns a name it couldn't match into 'no recalls'", async () => {
    const lost = await report({ "products/vehicle/models": { results: [{ model: "CIVIC" }] }, recallsByVehicle: { results: [] } }, { ...data, makes: {} });
    expect(lost.recalls).toBe("unmatched");
    expect(headline(lost)).toBe("Look up this car's recalls yourself.");
    expect(sellerQuestions(lost, null, null)[0]).toMatch(/NHTSA's site/);
  });

  test("won't say 'no recalls' while a similarly named model has some", async () => {
    const close = await report({ "products/vehicle/models": { results: [{ model: "ACCORD CROSSTOUR" }, { model: "ACCORD" }] }, recallsByVehicle: { results: [] } });
    expect(close.recalls).toBe("unmatched");
  });

  test("finds recalls under a name NHTSA's own list leaves out", async () => {
    const { recalls } = await report({ "products/vehicle/models": { results: [{ model: "CIVIC" }] } });
    expect(recalls).toHaveLength(4);
  });

  test("asks under every spelling in NHTSA's recall file", async () => {
    const filed = JSON.parse(readFileSync(new URL("../data/recall_names.json", import.meta.url), "utf8")) as RecallNames;
    nhtsa({ "make=MERCEDES-BENZ&model=C300": { results: [recall("22V189000")] }, "make=MERCEDES-BENZ&model=C%20300": { results: [recall("23V445000")] }, recallsByVehicle: { results: [] } });
    const result = await lookUpModel("Mercedes-Benz", "C300", 2022, null, { ...data, recallNames: filed });
    const found = result.ok && Array.isArray(result.report.recalls) ? result.report.recalls.map(({ campaign }) => campaign) : [];
    expect(found.sort()).toEqual(["22V189000", "23V445000"]);
  });

  test("asks under spellings only NHTSA's lookup uses, and for trucks sold as both Dodge and Ram", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => (asked.push(decodeURIComponent(url)), new Response(JSON.stringify({ results: [], Results: [] }))));
    const car = { vin: "", body: "", doors: "", drive: "", engine: "", fuel: "", builtIn: "", series: "", trim: "" };
    await findRecalls({ ...car, year: 2021, make: "MERCEDES-BENZ", model: "S-Class", trim: "S 580" }, ["S 580"], []);
    await findRecalls({ ...car, year: 2010, make: "DODGE", model: "RAM 3500" }, ["RAM 3500"], []);
    const has = (make: string, model: string) => asked.some((url) => url.endsWith(`&make=${make}&model=${model}`));
    expect([has("MERCEDES-BENZ", "S580"), has("MERCEDES-BENZ", "S 580"), has("DODGE", "RAM 3500"), has("RAM", "3500")]).toEqual([true, true, true, true]);
  });

  test("says there are none when NHTSA lists the model, but its recall file has nothing for it", async () => {
    const empty = { recallsByVehicle: { results: [] } };
    expect((await report(empty, { ...data, recallNames: { HONDA: { 2003: ["CIVIC"] } } })).recalls).toEqual([]);
    expect((await report(empty)).recalls).toBe("unmatched");
  });

  test("won't say 'no recalls' when only the recall file has a similar name", async () => {
    const empty = { "products/vehicle/models": { results: [{ model: "CIVIC" }] }, recallsByVehicle: { results: [] } };
    expect((await report(empty)).recalls).toEqual([]);
    expect((await report(empty, { ...data, recallNames: { HONDA: { 2003: ["ACCORD HYBRID"] } } })).recalls).toBe("unmatched");
  });

  test("looks under both of NHTSA's spellings of Mercedes, and treats Scion as a make", async () => {
    const decode = (Make: string, Model: string, Trim = "") => ({ DecodeVinValues: { Results: [{ ModelYear: "2008", Make, Model, Trim }] } });
    const mercedes = await report({ ...decode("MERCEDES-BENZ", "C-Class", "C300 4 MATIC"), "make=MERCEDES-BENZ": { results: [] }, "models?modelYear=2008&make=MERCEDES%20BENZ": { results: [{ model: "C300" }] } });
    expect(mercedes.recalls).toHaveLength(4);
    expect((await report(decode("TOYOTA", "Scion xB"))).car).toMatchObject({ make: "SCION", model: "xB" });
  });

  test("a car with nothing on file", async () => {
    const clean = await report({ "products/vehicle/models": { results: [{ model: "CIVIC" }] }, recallsByVehicle: { results: [] }, "model/ACCORD": { Results: [] } });
    expect(clean).toMatchObject({ recalls: [], rating: null });
  });

  test("tells an unknown VIN apart from NHTSA being down", async () => {
    nhtsa({ DecodeVinValues: { Results: [{ ModelYear: "", Make: "", Model: "" }] } });
    expect(await lookUpCar(VIN, null, data)).toMatchObject({ ok: false, problem: expect.stringMatching(/doesn't recognize/) });
    nhtsa({ DecodeVinValues: new Error("offline") });
    expect(await lookUpCar(VIN, null, data)).toMatchObject({ ok: false, problem: expect.stringMatching(/isn't answering/) });
  });

  test("a bad VIN or mileage never reaches NHTSA", async () => {
    vi.stubGlobal("fetch", () => { throw new Error("should not be called"); });
    expect(await lookUpCar("nope", null, data)).toMatchObject({ ok: false });
    expect(await lookUpCar(VIN, -5, data)).toMatchObject({ ok: false });
  });
});

test("compares the model year with the ones around it", async () => {
  expect(yearComparison(await report())).toMatch(/2\.\d times as many/);
});

test("names read naturally", () => {
  expect(["HONDA", "KIA", "BMW", "MERCEDES-BENZ", "328I", "CR-V", "UNITED STATES (USA)"].map(titleCase)).toEqual(["Honda", "Kia", "BMW", "Mercedes-Benz", "328I", "CR-V", "United States"]);
});

describe("picking a car from lists", () => {
  const all = JSON.parse(readFileSync(new URL("../data/complaints.json", import.meta.url), "utf8")) as ComplaintData;
  const labels = (make: string, year: number) => modelChoices(all, make, year).map(({ label }) => label);

  test("every make has models to pick", () => {
    for (const make of MAKES) expect(Array.from({ length: 33 }, (_, i) => modelChoices(all, make, 1995 + i).length).some(Boolean), make).toBe(true);
  });

  test("leaves out motorcycles and repeats, but keeps cars with numbers for names", () => {
    expect(labels("Honda", 2013)).toEqual(["Accord", "Accord Crosstour", "Civic", "Civic Hybrid", "CR-V", "CR-Z", "Crosstour", "Fit", "Insight", "Odyssey", "Pilot", "Ridgeline"]);
    expect(labels("BMW", 2011)).toEqual(expect.arrayContaining(["328i", "750Li", "M3", "X5", "1 Series"]));
    for (const label of labels("BMW", 2011)) expect(label).not.toMatch(/ US$| SAV$|1200|1300/);
    expect(labels("Ford", 2008)).toEqual(expect.arrayContaining(["F-150", "F-250 Super Duty"]));
    expect(labels("Ram", 2016)).toContain("1500");
    expect(labels("Mazda", 2014)).toContain("Mazda3");
  });

  test("a make isn't offered as its own model", () => {
    for (const make of MAKES) for (let year = 1995; year <= 2026; year++) expect(modelChoices(all, make, year).map(({ name }) => name)).not.toContain(make.toUpperCase());
  });

  test("a make or year with nothing on file gives an empty list", () => {
    expect(modelChoices(all, "Ford", 1950)).toEqual([]);
    expect(modelChoices(all, "", Number.NaN)).toEqual([]);
  });

  test("a Mercedes is looked up by its badge and by its class", () => {
    expect(pickedModel("Mercedes-Benz", "C250")).toEqual({ model: "C-Class", trim: "C250" });
    expect(pickedModel("Mercedes-Benz", "SPRINTER 2500")).toEqual({ model: "SPRINTER 2500", trim: "" });
    expect(pickedModel("Honda", "ACCORD")).toEqual({ model: "ACCORD", trim: "" });
  });

  test("looks up the recalls, and asks for the VIN because there isn't one", async () => {
    nhtsa();
    const result = await lookUpModel("Honda", "ACCORD", 2003, 125_000, all);
    if (!result.ok) throw new Error(result.problem);
    expect(result.report).toMatchObject({ car: { vin: "", year: 2003, make: "HONDA" }, miles: 125_000 });
    expect(result.report.recalls).toHaveLength(4);
    const steps = firstSteps(result.report, null);
    expect(steps).toHaveLength(3);
    expect(steps[0]).toMatchObject({ text: expect.stringMatching(/3 recalls.*Ask the seller for the VIN/), link: { href: "https://www.nhtsa.gov/recalls" } });
  });

  test("only takes cars from the lists", async () => {
    vi.stubGlobal("fetch", () => { throw new Error("should not be called"); });
    for (const [make, model, year, miles] of [["Honda", "GOLD WING", 2003, null], ["Nope", "ACCORD", 2003, null], ["Honda", "ACCORD", 1900, null], ["Honda", "ACCORD", 2003, -1]] as const) {
      expect(await lookUpModel(make, model, year, miles, all)).toMatchObject({ ok: false });
    }
  });
});

describe("three things to do first", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

  test("always three, ending with a mechanic", async () => {
    for (const [changes, from] of [[{}, data], [{ recallsByVehicle: new Error("offline") }, data], [{ recallsByVehicle: { results: [] } }, { ...data, makes: {} }]] as const) {
      const steps = firstSteps(await report(changes, from), null);
      expect(steps).toHaveLength(3);
      expect(steps[2]!.text).toMatch(/^Have a mechanic you choose/);
    }
    expect(firstSteps(null, null)).toMatchObject([{ text: expect.stringMatching(/title/) }, { link: { href: "/visit" } }, { text: expect.stringMatching(/^Have a mechanic/) }]);
  });

  test("a failed recall lookup is never told as good news", async () => {
    expect(firstSteps(await report({ recallsByVehicle: new Error("offline") }), null)[0]!.text).toMatch(/^We couldn't get/);
  });

  test("links to this exact car's recalls", async () => {
    expect(firstSteps(await report(), null)[0]!.link!.href).toBe(`https://www.nhtsa.gov/recalls?vin=${VIN}`);
  });
});

test("says when a part gives trouble, next to this car's miles", () => {
  const part = { part: "engine", count: 100, withMileage: 90, stillAhead: 10, usual: { from: 50_000, to: 100_000 } };
  expect(troubleTiming(part, null)).toBe("Half of them came between 50,000 and 100,000 miles.");
  expect(troubleTiming(part, 20_000)).toMatch(/hasn't reached that yet/);
  expect(troubleTiming(part, 100_000)).toMatch(/in that range now/);
  expect(troubleTiming(part, 120_000)).toMatch(/past that/);
  expect(troubleTiming({ ...part, usual: { from: 150_000, to: null } }, 900_000)).toMatch(/after 150,000 miles\. This car is in that range now/);
  expect(troubleTiming({ ...part, usual: { from: 0, to: 50_000 } }, 10_000)).toMatch(/^Most came in the first 50,000 miles/);
  expect(troubleTiming({ ...part, usual: null }, 10_000)).toMatch(/^Too few/);
});

test("government names in plain words", () => {
  expect(["SERVICE BRAKES, HYDRAULIC:FOUNDATION COMPONENTS", "ELECTRICAL SYSTEM:INVERTER", "POWER TRAIN:AUTOMATIC TRANSMISSION", "AIR BAGS:FRONTAL", "SOMETHING NEW:PART", ""].map(plainPart)).toEqual(["Brakes", "Electrical system", "Gears and drive parts", "Airbags", "Something new", "Another part"]);
  expect(["Hatchback/Liftback/Notchback", "Sport Utility Vehicle (SUV)/Multi-Purpose Vehicle (MPV)", "Sedan/Saloon", "Pickup", ""].map(plainBody)).toEqual(["Hatchback", "SUV", "Sedan", "Pickup", ""]);
  expect(["FWD", "RWD", "4x2", "AWD", "4WD", ""].map(plainDrive)).toEqual(["Front wheels", "Rear wheels", "Two wheels", "All four wheels", "All four wheels", ""]);
});
