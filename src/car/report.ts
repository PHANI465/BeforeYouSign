import { type ComplaintData, type ComplaintReport, complaintsFor, modelNames, recallNames } from "./complaints.ts";
import { type Car, decodeVin, findRating, findRecalls, type Rating, type Recall, UnknownVin } from "./nhtsa.ts";
import { MAKES, modelChoices, pickedModel } from "./makes.ts";
import { checkVin } from "./vin.ts";

export interface CarReport {
  /** Its `vin` is empty when the person only picked a make, model and year. */
  car: Car;
  vinWarning: string | null;
  miles: number | null;
  /** "unavailable" means NHTSA didn't answer, and "unmatched" that it lists the car under a name we couldn't match. Neither may be shown as "no recalls". */
  recalls: Recall[] | "unavailable" | "unmatched";
  rating: Rating | null | "unavailable";
  complaints: ComplaintReport | null;
}

/** Logs why a lookup failed, without the VIN. */
const unavailable = (lookup: string) => (error: unknown) => {
  console.error(`NHTSA ${lookup} lookup failed: ${error instanceof Error ? error.message : error}`);
  return "unavailable" as const;
};

export type Lookup = { ok: true; report: CarReport } | { ok: false; problem: string };

export async function lookUpCar(vinText: string, miles: number | null, data: ComplaintData): Promise<Lookup> {
  const check = checkVin(vinText);
  if (!check.ok) return check;
  if (wrongMiles(miles)) return { ok: false, problem: WRONG_MILES };

  let car: Car;
  try {
    car = await decodeVin(check.vin);
  } catch (error) {
    return {
      ok: false,
      problem: error instanceof UnknownVin ? "NHTSA doesn't recognize this VIN. Check each character." : "NHTSA's VIN lookup isn't answering right now. Try again in a few minutes.",
    };
  }
  return { ok: true, report: await reportOn(car, check.warning, miles, data) };
}

const WRONG_MILES = "That mileage doesn't look right.";
const wrongMiles = (miles: number | null) => miles !== null && !(miles >= 0 && miles <= 1_000_000);

/** For someone who knows the make, model and year, but doesn't have the VIN yet. */
export async function lookUpModel(make: string, model: string, year: number, miles: number | null, data: ComplaintData): Promise<Lookup> {
  const listed = MAKES.find((name) => name.toUpperCase() === make.toUpperCase());
  const choice = listed && modelChoices(data, listed, year).find(({ name }) => name === model);
  if (!choice) return { ok: false, problem: "Pick the car from the lists, or use its VIN." };
  if (wrongMiles(miles)) return { ok: false, problem: WRONG_MILES };
  const car: Car = { vin: "", year, make: listed.toUpperCase(), ...pickedModel(listed, choice.name), series: "", body: "", doors: "", drive: "", engine: "", fuel: "", builtIn: "" };
  return { ok: true, report: await reportOn(car, null, miles, data) };
}

async function reportOn(car: Car, vinWarning: string | null, miles: number | null, data: ComplaintData): Promise<CarReport> {
  const [recalls, rating] = await Promise.all([
    findRecalls(car, recallNames(data, car.make, car.year), modelNames(data, car.make, car.year)).catch(unavailable("recall")),
    findRating(car).catch(unavailable("rating")),
  ]);
  return { car, vinWarning, miles, recalls, rating, complaints: complaintsFor(data, car, miles) };
}
