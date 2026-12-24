import { matchingNames, type ModelNames, nameKey } from "./match.ts";

/** Written by scripts/build_recall_names.py: make, then year, then every name a recall was filed under. */
export type RecallNames = Record<string, Record<string, string[]>>;

/** Written by scripts/build_complaints.py. */
export interface ComplaintData {
  through: string;
  bandMiles: number;
  /** Make, then model, then year: the number of complaints, and for each part its count followed by counts per mileage band. */
  makes: Record<string, Record<string, { name: string; years: Record<string, [number, Record<string, number[]>]> }>>;
  recallNames?: RecallNames;
}

export const PART_NAMES: Record<string, string> = {
  brakes: "Brakes",
  engine: "Engine",
  transmission: "Transmission and drivetrain",
  electrical: "Electrical",
  steering: "Steering",
  suspension: "Suspension",
  airbags: "Airbags",
  fuel: "Fuel or hybrid system",
  body: "Body, doors and hood",
  lights: "Lights",
  windows: "Windows and wipers",
  speed: "Speed control",
  assist: "Driver-assist features",
  stability: "Stability control",
  seats: "Seats and seat belts",
  tires: "Tires and wheels",
};

export interface PartReport {
  part: string;
  count: number;
  /** Complaints that gave a mileage. */
  withMileage: number;
  /** The miles between which the middle half of them happened, to the nearest band edge. */
  usual: { from: number; to: number | null } | null;
  /** Of those with a mileage, how many happened at the car's current mileage or later. Null without a mileage. */
  stillAhead: number | null;
}

export interface ComplaintReport {
  through: string;
  listedAs: string[];
  total: number;
  parts: PartReport[];
  /** The same model in nearby years, for comparison. */
  years: { year: number; total: number }[];
}

/** Every name NHTSA has complaints under for this make and year. */
export const modelNames = (data: ComplaintData, make: string, year: number): string[] =>
  Object.values(data.makes[nameKey(make)] ?? {}).filter((model) => model.years[year]).map((model) => model.name);

/** Every name in NHTSA's recall file for this make and year. */
export const recallNames = (data: ComplaintData, make: string, year: number): string[] => data.recallNames?.[nameKey(make)]?.[year] ?? [];

const MIN_FOR_MILEAGE = 20;

export function complaintsFor(data: ComplaintData, car: ModelNames & { make: string; year: number }, miles: number | null): ComplaintReport | null {
  const models = Object.values(data.makes[nameKey(car.make)] ?? {});
  const inYear = models.filter((model) => model.years[car.year]);
  const names = matchingNames(car, inYear.map((model) => model.name));
  const matched = models.filter((model) => names.includes(model.name));
  if (matched.length === 0) return null;

  const totalIn = (year: number) => matched.reduce((sum, model) => sum + (model.years[year]?.[0] ?? 0), 0);
  const parts = new Map<string, number[]>();
  for (const model of matched) {
    for (const [part, counts] of Object.entries(model.years[car.year]?.[1] ?? {})) {
      const sum = parts.get(part) ?? counts.map(() => 0);
      parts.set(part, sum.map((value, i) => value + counts[i]!));
    }
  }

  return {
    through: data.through,
    listedAs: names,
    total: totalIn(car.year),
    parts: [...parts]
      .map(([part, [count, ...bands]]) => describe(part, count!, bands, data.bandMiles, miles))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    years: [-2, -1, 0, 1, 2].map((step) => ({ year: car.year + step, total: totalIn(car.year + step) })).filter(({ total }) => total > 0),
  };
}

function describe(part: string, count: number, bands: number[], bandMiles: number, miles: number | null): PartReport {
  const withMileage = bands.reduce((sum, value) => sum + value, 0);
  const report: PartReport = { part, count, withMileage, usual: null, stillAhead: null };
  if (withMileage < MIN_FOR_MILEAGE) return report;

  const bandAt = (share: number) => {
    let seen = 0;
    return bands.findIndex((value) => (seen += value) >= share * withMileage);
  };
  const last = bandAt(0.75);
  report.usual = { from: bandAt(0.25) * bandMiles, to: last === bands.length - 1 ? null : (last + 1) * bandMiles };

  if (miles !== null) {
    const current = Math.min(Math.floor(miles / bandMiles), bands.length - 1);
    // The current band counts in proportion to how much of it is left to drive.
    const left = current === bands.length - 1 ? 1 : 1 - (miles % bandMiles) / bandMiles;
    report.stillAhead = Math.round(bands.slice(current + 1).reduce((sum, value) => sum + value, bands[current]! * left));
  }
  return report;
}
