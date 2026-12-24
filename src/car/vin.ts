const VALUES: Record<string, number> = Object.fromEntries([
  ..."0123456789".split("").map((digit) => [digit, Number(digit)]),
  ..."ABCDEFGH".split("").map((letter, i) => [letter, i + 1]),
  ..."JKLMN".split("").map((letter, i) => [letter, i + 1]),
  ["P", 7],
  ["R", 9],
  ..."STUVWXYZ".split("").map((letter, i) => [letter, i + 2]),
]);
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

export type VinCheck = { ok: true; vin: string; warning: string | null } | { ok: false; problem: string };

/** Checks a VIN as typed. The 9th character of a North American VIN is computed from the other 16, which catches most typos. */
export function checkVin(text: string): VinCheck {
  const vin = text.toUpperCase().replace(/[\s-]/g, "");
  if (vin === "") return { ok: false, problem: "Enter the car's VIN." };
  if (/[^A-Z0-9]/.test(vin)) return { ok: false, problem: "A VIN only has letters and numbers." };
  if (vin.length !== 17) return { ok: false, problem: `A VIN has 17 characters, and this has ${vin.length}. Cars from before 1981 used shorter ones, which can't be looked up here.` };
  if (/[IOQ]/.test(vin)) return { ok: false, problem: "VINs never use the letters I, O or Q. Check for a 1 or a 0." };

  const remainder = [...vin].reduce((sum, character, i) => sum + VALUES[character]! * WEIGHTS[i]!, 0) % 11;
  const expected = remainder === 10 ? "X" : String(remainder);
  if (vin[8] === expected) return { ok: true, vin, warning: null };
  return /^[1-5]/.test(vin)
    ? { ok: false, problem: "This isn't a valid VIN, so at least one character is wrong. Check it against the car or the title." }
    : { ok: true, vin, warning: "This VIN doesn't pass the check used in North America. If the car was built to be sold in the US, a character may be wrong." };
}
