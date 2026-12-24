import { type ComplaintData, type ComplaintReport, complaintsFor, modelNames } from "./complaints.ts";
import { type Car, decodeVin, findRating, findRecalls, type Rating, type Recall, UnknownVin } from "./nhtsa.ts";
import { checkVin } from "./vin.ts";

export interface CarReport {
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
  if (miles !== null && !(miles >= 0 && miles <= 1_000_000)) return { ok: false, problem: "That mileage doesn't look right." };

  let car: Car;
  try {
    car = await decodeVin(check.vin);
  } catch (error) {
    return {
      ok: false,
      problem: error instanceof UnknownVin ? "NHTSA doesn't recognize this VIN. Check each character." : "NHTSA's VIN lookup isn't answering right now. Try again in a few minutes.",
    };
  }
  const [recalls, rating] = await Promise.all([findRecalls(car, modelNames(data, car.make, car.year)).catch(unavailable("recall")), findRating(car).catch(unavailable("rating"))]);
  return { ok: true, report: { car, vinWarning: check.warning, miles, recalls, rating, complaints: complaintsFor(data, car, miles) } };
}
