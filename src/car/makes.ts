import type { ComplaintData } from "./complaints.ts";
import { nameKey, titleCase } from "./match.ts";

/** Car makes people can pick, as they're written on the car. NHTSA's data also covers trailers, buses and motorhomes. */
export const MAKES = [
  "Acura", "Alfa Romeo", "Audi", "BMW", "Buick", "Cadillac", "Chevrolet", "Chrysler", "Daewoo", "Dodge", "Fiat", "Ford", "Genesis", "GMC", "Honda", "Hummer", "Hyundai", "Infiniti", "Isuzu", "Jaguar", "Jeep",
  "Kia", "Land Rover", "Lexus", "Lincoln", "Mazda", "Mercedes-Benz", "Mercury", "Mini", "Mitsubishi", "Nissan", "Oldsmobile", "Plymouth", "Polestar", "Pontiac", "Porsche", "Ram", "Rivian", "Saab", "Saturn",
  "Scion", "Smart", "Subaru", "Suzuki", "Tesla", "Toyota", "Volkswagen", "Volvo",
] as const;

/** NHTSA files motorcycles, and a few typing mistakes, under the same makes as cars. */
const NOT_A_CAR = /^(redundant|unknown|gold ?wing|(cbr?|crf|vtx?|vfr|nc|pcx|gl|st|xr|nrx|shadow|rebel|grom|fury|valkyrie|gsx?|gsxr|dr|rm|vl|vz|boulevard|burgman|hayabusa|katana|v-?strom|bandit|intruder|marauder|savage)[ -]?\w*\d|(r|k|f|g|s|c) ?\d{3,4} ?(r|rs|rt|s|gs|gt|gtl|st|lt|xr|rr|c|cs|cl|adventure)?$|(shadow|rebel|boulevard|burgman|hayabusa|katana|intruder)\b)/i;
/** F-150s and Silverado 1500s also look like a letter and a number, but Ford and Chevrolet make no motorcycles. */
const BIKE_MAKES = new Set(["HONDA", "BMW", "SUZUKI"]);

export interface ModelChoice {
  /** The name NHTSA files it under. */
  name: string;
  label: string;
}

/** Models with complaints on file for this make and year. Ones with only a few are often typing mistakes. */
export function modelChoices(data: ComplaintData, make: string, year: number): ModelChoice[] {
  const key = nameKey(make);
  const names = Object.values(data.makes[key] ?? {})
    .filter((model) => (model.years[year]?.[0] ?? 0) >= 5 && !(BIKE_MAKES.has(key) && NOT_A_CAR.test(model.name)) && !/^redundant/i.test(model.name) && nameKey(model.name) !== key)
    .map(({ name }) => name);
  // "335I US" and "X5 SAV" are other ways of writing "335I" and "X5".
  const own = names.filter((name) => !names.includes(name.replace(/ (US|SAV)$/, "")) || !/ (US|SAV)$/.test(name));
  return own.map((name) => ({ name, label: modelLabel(key, name) })).sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
}

function modelLabel(makeKey: string, name: string): string {
  if (makeKey === "BMW") return name.replace("GRAN TURISMO", "Gran Turismo").replace(" DIESEL SAV", " diesel").replace(/^(\d{3}L?)(XI|I|D|E|XD|IS)\b/, (_, number: string, letters: string) => number + letters.toLowerCase().replace("l", "L")).replace("SERIES", "Series");
  return titleCase(name).replace(/ Sd$/i, " Super Duty").replace(/^Amg\b/, "AMG").replace("Promaster", "ProMaster").replace(/^MAZDA(\d)/, "Mazda$1");
}

/** What the VIN decoder would say about a model someone picked from the list, as far as that can be known. */
export function pickedModel(make: string, name: string): { model: string; trim: string } {
  // Complaints call it a "C250", and recalls a "C-Class".
  const badge = nameKey(make) === "MERCEDESBENZ" ? /^([A-Z]{1,3}) ?\d{2,3}/.exec(name) : null;
  return badge ? { model: `${badge[1]}-Class`, trim: name } : { model: name, trim: "" };
}
