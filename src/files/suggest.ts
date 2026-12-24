import { checkVin } from "../car/vin.ts";
import type { CheckedFacts } from "./facts.ts";

export const MILES_PER_KM = 0.621371;
export const inMiles = ({ reading, unit }: { reading: number; unit: "miles" | "km" }) => (unit === "km" ? Math.round(reading * MILES_PER_KM) : reading);

/** What the seller is asking, to carry into the offer comparison. */
export const askingPrice = (facts: CheckedFacts) => facts.price.find(({ dollars, proof }) => proof !== "missing" && dollars >= 1 && dollars <= 1e7)?.dollars ?? null;

/** The VIN most of the files use and the latest mileage, to look the car up with. */
export function suggestLookup(facts: CheckedFacts): { vin: string; miles: number | null } | null {
  const uses = new Map<string, number>();
  for (const { vin, proof } of facts.vins) {
    const check = checkVin(vin);
    if (check.ok && proof !== "missing") uses.set(check.vin, (uses.get(check.vin) ?? 0) + 1);
  }
  const vin = [...uses].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!vin) return null;
  const latest = facts.mileage.filter(({ date, proof }) => date !== "" && proof !== "missing").sort((a, b) => b.date.localeCompare(a.date))[0];
  return { vin, miles: latest ? inMiles(latest) : null };
}
