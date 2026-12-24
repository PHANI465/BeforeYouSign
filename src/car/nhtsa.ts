import { z } from "zod";
import { matchingNames, type ModelNames, nameKey, titleCase } from "./match.ts";

const VPIC = "https://vpic.nhtsa.dot.gov/api/vehicles";
const NHTSA = "https://api.nhtsa.gov";
const DAY = 86_400;

export interface Car extends ModelNames {
  vin: string;
  year: number;
  make: string;
  body: string;
  doors: string;
  drive: string;
  engine: string;
  fuel: string;
  builtIn: string;
}

export interface Recall {
  campaign: string;
  date: string;
  part: string;
  summary: string;
  risk: string;
  fix: string;
  /** NHTSA tells owners not to drive the car, or to park it outside, until it is fixed. */
  urgent: "don't drive" | "park outside" | null;
  /** A recall of an aftermarket part sold for this car. It only matters if someone fitted that part. */
  addedPart: boolean;
}

/** Stars from 1 to 5. Null means that part wasn't rated. */
export interface Rating {
  testedAs: string;
  overall: number | null;
  front: number | null;
  side: number | null;
  rollover: number | null;
  /** Cars before 2011 took easier tests, so their stars can't be compared with newer ones. */
  olderTest: boolean;
}

/** NHTSA answered, but it doesn't know this VIN. */
export class UnknownVin extends Error {}

/** Answers about a model are kept for a day, to go easy on NHTSA. Answers about one VIN are never kept. */
async function get<T>(url: string, schema: z.ZodType<T>, keep = true): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(9_000), ...(keep ? { next: { revalidate: DAY } } : { cache: "no-store" as const }) });
  const body: unknown = await response.json().catch(() => null);
  const parsed = schema.safeParse(body);
  // NHTSA sends status 400 with a normal empty list when it has no records, so the body decides.
  if (!parsed.success) throw new Error(`NHTSA sent an unexpected answer (${response.status}).`);
  return parsed.data;
}

const text = z.string().nullish().transform((value) => (value && value !== "Not Applicable" ? value.trim() : ""));

const decoded = z.object({
  Results: z.array(
    z.object({
      ModelYear: text, Make: text, Model: text, Series: text, Trim: text, ElectrificationLevel: text, BodyClass: text, Doors: text,
      DriveType: text, DisplacementL: text, EngineCylinders: text, FuelTypePrimary: text, PlantCity: text, PlantState: text, PlantCountry: text,
    }),
  ).min(1),
});

export async function decodeVin(vin: string): Promise<Car> {
  const row = (await get(`${VPIC}/DecodeVinValues/${encodeURIComponent(vin)}?format=json`, decoded, false)).Results[0]!;
  if (!row.Make || !row.Model || !/^\d{4}$/.test(row.ModelYear)) throw new UnknownVin();
  const litres = Number(row.DisplacementL);
  // The decoder calls these "Toyota" "Scion xB". Everywhere else at NHTSA, Scion is the make.
  const scion = /^Scion /i.test(row.Model);
  return {
    vin,
    year: Number(row.ModelYear),
    make: scion ? "SCION" : row.Make,
    model: scion ? row.Model.slice(6) : row.Model,
    series: row.Series,
    trim: row.Trim,
    electrification: row.ElectrificationLevel,
    body: row.BodyClass,
    doors: row.Doors,
    drive: row.DriveType.split("/")[0]!.trim(),
    engine: [litres > 0 ? `${litres.toFixed(1)} L` : "", row.EngineCylinders ? `${row.EngineCylinders} cylinders` : ""].filter(Boolean).join(", "),
    fuel: row.FuelTypePrimary,
    builtIn: [row.PlantCity, row.PlantState, row.PlantCountry].filter(Boolean).map(titleCase).join(", "),
  };
}

/** NHTSA's lookup files "S 580" partly under "S580", and "E350" partly under "E-350". */
function spellings(name: string): string[] {
  const upper = name.toUpperCase();
  const parts = /^([A-Z]{1,3})[ -]?(\d.*)$/.exec(upper);
  return parts ? [upper, `${parts[1]}${parts[2]}`, `${parts[1]} ${parts[2]}`, `${parts[1]}-${parts[2]}`] : [upper];
}

/** Ram split from Dodge around 2010, and NHTSA files the trucks of those years under both. */
function soldAs(car: Car, name: string): [string, string][] {
  const truck = /^(?:RAM ?)?([1-5]500)\b/.exec(name);
  if (!truck || car.year < 2009 || car.year > 2013) return [];
  if (car.make === "DODGE") return [["RAM", truck[1]!]];
  return car.make === "RAM" ? [["DODGE", `RAM ${truck[1]}`]] : [];
}

const listedModels = z.object({ results: z.array(z.object({ model: z.string() })) });
const recallList = z.object({
  results: z.array(
    z.object({
      NHTSACampaignNumber: z.string(), ReportReceivedDate: text, Component: text, Summary: text, Consequence: text, Remedy: text,
      parkIt: z.boolean().nullish(), parkOutSide: z.boolean().nullish(),
    }),
  ),
});

/** NHTSA sends only the first 20 or so models unless asked for more, and the biggest makes have over 60. */
const WHOLE_LIST = "max=1000";

/**
 * Recalls for this model and year. NHTSA's list of models with recalls leaves some names out, so `filedNames` adds the
 * ones in its recall file, and `ownerNames` the ones owners' complaints were filed under. "unmatched" means NHTSA may
 * list the car under a name this site couldn't match, so whether it has recalls isn't known. An empty list is only
 * returned when a name matched, it has no recalls, and no similarly named model has any either.
 */
export async function findRecalls(car: Car, filedNames: string[], ownerNames: string[]): Promise<Recall[] | "unmatched"> {
  // Mercedes is the one car make NHTSA spells two ways, with different recalls under each.
  const makes = car.make === "MERCEDES-BENZ" ? [car.make, "MERCEDES BENZ"] : [car.make];
  const query = (make: string) => `modelYear=${car.year}&make=${encodeURIComponent(make)}`;
  const lookups = await Promise.all(makes.map((make) => get(`${NHTSA}/products/vehicle/models?${query(make)}&issueType=r&${WHOLE_LIST}`, listedModels)));
  const listed = lookups.flatMap((list) => list.results.map(({ model }) => model));
  const names = matchingNames(car, [...filedNames, ...listed, ...ownerNames]);
  const asked = new Set((names.length > 0 ? names : [car.model]).flatMap(spellings).flatMap((name) => [...makes.map((make) => [make, name]), ...soldAs(car, name)]).map(([make, name]) => `${query(make!)}&model=${encodeURIComponent(name!)}`));
  const lists = await Promise.all([...asked].map((address) => get(`${NHTSA}/recalls/recallsByVehicle?${address}`, recallList)));
  if (lists.every((list) => list.results.length === 0)) {
    // Mercedes lists an "E-Class" as "E350" and so on, so only the letters before "Class" have to agree.
    const model = nameKey(car.model).replace(/CLASS$/, "");
    // NHTSA's own list also has models without recalls, so its recall file is the better guide.
    const similar = (filedNames.length > 0 ? filedNames : listed).some((name) => nameKey(name).startsWith(model) || model.startsWith(nameKey(name)));
    return names.length > 0 && !similar ? [] : "unmatched";
  }
  const recalls = new Map<string, Recall>();
  for (const row of lists.flatMap((list) => list.results)) {
    recalls.set(row.NHTSACampaignNumber, {
      campaign: row.NHTSACampaignNumber,
      date: row.ReportReceivedDate.split("/").reverse().join("-"),
      part: row.Component,
      summary: row.Summary,
      risk: row.Consequence,
      fix: row.Remedy,
      // The letter after the year says what was recalled: V is a vehicle, and E, T and C are equipment, tires and child seats.
      addedPart: !/^\d\dV/.test(row.NHTSACampaignNumber),
      urgent: row.parkIt ? "don't drive" : row.parkOutSide ? "park outside" : null,
    });
  }
  return [...recalls.values()].sort((a, b) => Number(b.urgent !== null) - Number(a.urgent !== null) || b.date.localeCompare(a.date));
}

const ratedModels = z.object({ Results: z.array(z.object({ Model: z.string() })) });
const ratedCars = z.object({ Results: z.array(z.object({ VehicleId: z.number(), VehicleDescription: z.string().nullish() })) });
const ratingList = z.object({
  Results: z.array(
    z.object({
      OverallRating: text, OverallFrontCrashRating: text, OverallSideCrashRating: text, RolloverRating: text,
      FrontCrashDriversideRating: text, SideCrashDriversideRating: text, RolloverRating2: text,
    }),
  ),
});

/** Crash-test stars for the version closest to this car, or null when NHTSA didn't rate it. */
export async function findRating(car: Car): Promise<Rating | null> {
  const base = `${NHTSA}/SafetyRatings/modelyear/${car.year}/make/${encodeURIComponent(car.make)}`;
  const listed = await get(base, ratedModels);
  const names = matchingNames(car, listed.Results.map(({ Model }) => Model)).slice(0, 3);
  const lists = await Promise.all(names.map((name) => get(`${base}/model/${encodeURIComponent(name)}`, ratedCars)));
  const tested = lists.flatMap((list) => list.Results).filter((entry) => entry.VehicleId > 0);
  if (tested.length === 0) return null;

  // Descriptions look like "2013 Honda Accord 4 DR FWD".
  const drive = /^(AWD|4WD|4x4)/i.test(car.drive) ? /AWD|4WD|4X4/i : /RWD|4x2/i.test(car.drive) ? /RWD|4X2/i : /FWD/i;
  const doors = new RegExp(`\\b${car.doors || "4"}[ -]?DR\\b`, "i");
  const closeness = (description: string) => Number(doors.test(description)) * 2 + Number(drive.test(description)) + Number(nameKey(description).includes(nameKey(car.model)));
  const best = tested.reduce((a, b) => (closeness(b.VehicleDescription ?? "") > closeness(a.VehicleDescription ?? "") ? b : a));

  const stars = (await get(`${NHTSA}/SafetyRatings/VehicleId/${best.VehicleId}`, ratingList)).Results[0];
  if (!stars) return null;
  const first = (...values: string[]) => values.filter((value) => /^[1-5]$/.test(value)).map(Number)[0] ?? null;
  const rating: Rating = {
    testedAs: best.VehicleDescription ?? "",
    overall: first(stars.OverallRating),
    // Cars before 2011 only have ratings for the driver's side.
    front: first(stars.OverallFrontCrashRating, stars.FrontCrashDriversideRating),
    side: first(stars.OverallSideCrashRating, stars.SideCrashDriversideRating),
    rollover: first(stars.RolloverRating, stars.RolloverRating2),
    olderTest: car.year < 2011,
  };
  return [rating.overall, rating.front, rating.side, rating.rollover].some((value) => value !== null) ? rating : null;
}
