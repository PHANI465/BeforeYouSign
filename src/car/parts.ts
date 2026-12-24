/** NHTSA's names for the parts of a car, in words anyone knows. The first match wins. */
const PLAIN: [RegExp, string][] = [
  [/^air ?bags?/i, "Airbags"],
  [/^parking brake/i, "Parking brake"],
  [/^service brakes?/i, "Brakes"],
  [/^hybrid propulsion|^electric (propulsion|motor)/i, "Hybrid or electric motor and battery"],
  [/^electrical system/i, "Electrical system"],
  [/^power ?train/i, "Gears and drive parts"],
  [/^fuel system/i, "Fuel system"],
  [/^engine/i, "Engine"],
  [/^steering/i, "Steering"],
  [/^suspension/i, "Suspension (what smooths the ride)"],
  [/^seat belts?/i, "Seat belts"],
  [/^seats?/i, "Seats"],
  [/^structure/i, "Body and frame"],
  [/^visibility/i, "Windows, mirrors and wipers"],
  [/^(exterior|interior) lighting/i, "Lights"],
  [/^vehicle speed control/i, "Gas pedal and speed control"],
  [/^tires?/i, "Tires"],
  [/^wheels?/i, "Wheels"],
  [/^latches/i, "Doors, hood and locks"],
  [/^forward collision|^lane departure/i, "Crash-warning and automatic braking"],
  [/^back ?over/i, "Backup camera"],
  [/^electronic stability|^traction control/i, "Skid control"],
  [/label/i, "A label or sticker"],
  [/^child seat/i, "Child seat"],
  [/^trailer/i, "Trailer hitch"],
];

/** The VIN decoder's body names, such as "Hatchback/Liftback/Notchback" and "Sport Utility Vehicle (SUV)/Multi-Purpose Vehicle (MPV)". */
export function plainBody(raw: string): string {
  if (/sport utility/i.test(raw)) return "SUV";
  return raw.split("/")[0]!.replace(/\s*\(.*\)$/, "").trim();
}

/** "4x2" could be either end, so it only says two. */
export function plainDrive(raw: string): string {
  if (/^FWD/i.test(raw)) return "Front wheels";
  if (/^RWD/i.test(raw)) return "Rear wheels";
  if (/^4x2/i.test(raw)) return "Two wheels";
  return /^(AWD|4WD|4x4)/i.test(raw) ? "All four wheels" : raw;
}

/** "SERVICE BRAKES, HYDRAULIC:FOUNDATION COMPONENTS" becomes "Brakes". */
export function plainPart(raw: string): string {
  const known = PLAIN.find(([pattern]) => pattern.test(raw.trim()));
  if (known) return known[1];
  const first = raw.split(":")[0]!.trim().toLowerCase();
  return first ? first[0]!.toUpperCase() + first.slice(1) : "Another part";
}
