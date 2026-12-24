/** What the VIN decoder says about a car, in its own words. */
export interface ModelNames {
  model: string;
  series: string;
  trim: string;
  /** The decoder's "ElectrificationLevel", such as "Strong HEV (Hybrid Electric Vehicle)". */
  electrification?: string;
  /** The decoder's "BodyClass", such as "Hatchback/Liftback/Notchback". */
  body?: string;
}

export const nameKey = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** "UNITED STATES (USA)" becomes "United States". Codes such as "CR-V", "328I" and "BMW" stay as they are. */
export const titleCase = (text: string) =>
  text.replace(/\s*\(.*\)$/, "").replace(/[^\s-]+/g, (word) => (word.length <= 2 || /\d/.test(word) || !/[AEIOUY]/i.test(word) ? word : word[0]!.toUpperCase() + word.slice(1).toLowerCase()));

/** Pickups the decoder sizes by payload are listed by number. */
const TONNAGE: [RegExp, string][] = [
  [/1\/2 ton/i, "1500"],
  [/3\/4 ton/i, "2500"],
  [/\b1 ton/i, "3500"],
];

/**
 * NHTSA's VIN decoder and its complaint, recall and rating lists name models differently: "Silverado" with series
 * "1/2 Ton" is "SILVERADO 1500" elsewhere, and a "C-Class" with trim "C300 4MATIC" is "C300". This finds the listed
 * names that mean this car. It returns nothing rather than a different model.
 */
export function matchingNames(car: ModelNames, listed: string[]): string[] {
  // The decoder sometimes gives two names at once: "Caravan/Grand Caravan".
  const models = car.model.split("/").map(nameKey).filter(Boolean);
  if (models.length === 0) return [];
  const words = (text: string) => [...text.split(/[\s,/]+/), ...text.split(/[\s,/-]+/)];
  const extras = [car.series, car.trim, ...words(car.series), ...words(car.trim)].map(nameKey).filter(Boolean);
  extras.push(...TONNAGE.filter(([size]) => size.test(car.series)).map(([, number]) => number), "SD", "SUPERDUTY");
  if (/PHEV/.test(car.electrification ?? "")) extras.push("PLUGINHYBRID", "HYBRID", "ENERGI", "PRIME");
  else if (/HEV/.test(car.electrification ?? "")) extras.push("HYBRID");
  else if (/BEV/.test(car.electrification ?? "")) extras.push("ELECTRIC", "EV", "BEV");

  extras.push(...["HATCHBACK", "CONVERTIBLE", "WAGON", "COUPE", "SEDAN"].filter((style) => nameKey(car.body ?? "").includes(style)));

  const exact = new Set(models.flatMap((model) => [model, ...extras.map((extra) => model + extra), nameKey(car.series) + model, nameKey(car.trim) + model]));
  // Some makes list the badge ("C300", "328I") instead of, or as well as, the model line.
  const badges = new Set(extras.filter((extra) => /[A-Z]/.test(extra) && /\d/.test(extra) && extra.length >= 3));
  const found = listed.filter((name) => exact.has(nameKey(name)) || badges.has(nameKey(name)));
  if (found.length > 0) return [...new Set(found)];

  // "TRANSIT" for a "Transit-350", or "PRIUS" for a "Prius Two Eco".
  const starts = listed.filter((name) => {
    const candidate = nameKey(name);
    const cutsNumber = (model: string) => /\d$/.test(candidate) && /\d/.test(model[candidate.length] ?? "");
    return candidate.length >= 3 && models.some((model) => model.startsWith(candidate) && !cutsNumber(model));
  });
  const longest = Math.max(0, ...starts.map((name) => nameKey(name).length));
  return [...new Set(starts.filter((name) => nameKey(name).length === longest))];
}
