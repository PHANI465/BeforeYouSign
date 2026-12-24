import type { PartReport } from "./complaints.ts";
import type { Recall } from "./nhtsa.ts";
import type { CheckedFacts } from "../files/facts.ts";
import type { Verdict } from "../files/judge.ts";
import { PART_NAMES } from "./complaints.ts";
import type { CarReport } from "./report.ts";

/** A part stands out when it draws a lot of complaints and a large share of them. */
export function standoutPart(report: CarReport): PartReport | null {
  const top = report.complaints?.parts[0];
  return top && top.count >= 40 && top.count >= report.complaints!.total * 0.25 ? top : null;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Part names that read well in the middle of a sentence. */
const IN_A_SENTENCE: Record<string, string> = {
  electrical: "electrical system",
  fuel: "fuel system",
  body: "body and doors",
  windows: "windows and wipers",
  speed: "speed control",
  assist: "driver-assist features",
  stability: "stability control",
  seats: "seats and seat belts",
};
const partName = (part: string) => IN_A_SENTENCE[part] ?? part;
const hasOrHave = (part: string) => (partName(part).endsWith("s") ? "Have" : "Has");

/** Recalls of the car itself, leaving out aftermarket parts it may never have had. */
export const carRecalls = (recalls: Recall[]) => recalls.filter((recall) => !recall.addedPart);

export function headline(report: CarReport): string {
  const recalls = typeof report.recalls === "string" ? report.recalls : carRecalls(report.recalls);
  const part = standoutPart(report);
  if (recalls === "unavailable") return "NHTSA's recall list isn't answering.";
  if (recalls === "unmatched") return "Look up this car's recalls yourself.";
  if (recalls.length > 0 && part) return `Ask about ${plural(recalls.length, "recall")} and the ${partName(part.part)}.`;
  if (recalls.length > 0) return `Ask about ${plural(recalls.length, "recall")}.`;
  if (part) return `Ask about the ${partName(part.part)}.`;
  return report.complaints ? "No recalls or standout complaints." : "No recalls listed for this model.";
}

/** Questions the government data raises about this model. */
function modelQuestions(report: CarReport): string[] {
  const recalls = typeof report.recalls === "string" ? report.recalls : carRecalls(report.recalls);
  const part = standoutPart(report);
  const list: string[] = [];
  if (typeof recalls === "string") list.push("Which recalls apply to this car, and were they fixed? Look up its VIN on NHTSA's site before you buy.");
  else if (recalls.length > 0) list.push(`Can you show that ${recalls.length === 1 ? "the recall was" : "all the recalls were"} fixed? Dealers do recall repairs for free.`);
  if (part) {
    list.push(partQuestion(report, part));
  }
  return list;
}

function partQuestion({ miles }: CarReport, part: PartReport): string {
  const mostlyBefore = part.stillAhead !== null && part.stillAhead < part.withMileage / 2;
  return miles !== null && mostlyBefore
    ? `${hasOrHave(part.part)} the ${partName(part.part)} ever been repaired or replaced? Most complaints came at a lower mileage than this car has.`
    : `${hasOrHave(part.part)} the ${partName(part.part)} ever been repaired or replaced, and is there a receipt?`;
}

/** What to ask the seller: first what the files raise, then what the model's record raises, then what to ask about any car. */
export function sellerQuestions(report: CarReport | null, verdict: Verdict | null, facts: CheckedFacts | null): string[] {
  const loanAsked = verdict !== null && facts!.titles.some(({ kind, proof }) => kind === "lien" && proof !== "missing");
  return [
    ...new Set([
      ...(verdict?.findings.map(({ ask }) => ask) ?? []),
      ...(report ? modelQuestions(report) : []),
      loanAsked ? "Do you have the title, in your name?" : "Do you have the title, in your name, with no loan on it?",
      ...(facts?.repairs.some(({ proof }) => proof !== "missing") ? [] : ["Can I see the service records?"]),
      "Can my own mechanic inspect it before I pay?",
    ]),
  ];
}

export interface Step {
  text: string;
  link?: { href: string; label: string };
}

export const recallPage = (vin: string) => `https://www.nhtsa.gov/recalls${vin ? `?vin=${vin}` : ""}`;

/** The three things to do first, for someone who will read nothing else. The mechanic always comes last. */
export function firstSteps(report: CarReport | null, verdict: Verdict | null): Step[] {
  const steps: Step[] = (verdict?.findings ?? []).map(({ ask }) => ({ text: `Ask the seller: “${ask}”` }));
  const part = report && standoutPart(report);
  if (report) {
    const recalls = typeof report.recalls === "string" ? null : carRecalls(report.recalls);
    const { vin } = report.car;
    const known = recalls === null ? "We couldn't get this model's recalls." : recalls.length > 0 ? `This model has had ${plural(recalls.length, "recall")}, which are safety problems the maker has to fix.` : "No recalls are listed for this model.";
    const recall: Step = vin
      ? { text: `${known} Check this exact car, because that shows what still needs fixing.`, link: { href: recallPage(vin), label: "Check it on NHTSA's site" } }
      : { text: `${known} Ask the seller for the VIN, the car's own 17-character number, because only that shows what this exact car still needs.`, link: { href: recallPage(vin), label: "Check a VIN on NHTSA's site" } };
    // A problem in the seller's own papers comes before one that only might affect the car, unless it isn't safe to drive.
    const urgent = recalls?.some((item) => item.urgent) ?? false;
    steps.splice(urgent ? 0 : Math.min(1, steps.length), 0, recall);
    if (part) steps.push({ text: `Ask the seller: “${partQuestion(report, part)}”` });
  }
  steps.push(
    { text: "Ask the seller for the title and the repair bills. The title should be in the seller's name." },
    { text: "See the car in daylight, and use the checklist while you look.", link: { href: "/visit", label: "Open the checklist" } },
  );
  return [
    ...steps.slice(0, 2),
    { text: `Have a mechanic you choose look at the car before you pay.${part ? ` Ask them to check the ${partName(part.part)} first.` : ""}` },
  ];
}

/** When a part tends to give trouble, compared with the miles on this car. */
export function troubleTiming(part: PartReport, miles: number | null): string {
  if (!part.usual) return "Too few owners gave their mileage to say when.";
  const { from, to } = part.usual;
  const n = (value: number) => value.toLocaleString("en-US");
  const when = to === null ? `Half of them came after ${n(from)} miles.` : from === 0 ? `Most came in the first ${n(to)} miles.` : `Half of them came between ${n(from)} and ${n(to)} miles.`;
  if (miles === null) return when;
  if (miles < from) return `${when} This car hasn't reached that yet.`;
  if (to === null || miles <= to) return `${when} This car is in that range now.`;
  return `${when} This car is past that, so ask if it was repaired.`;
}

export const plainPartName = (part: string) => PART_NAMES[part] ?? part;

/** What to have a mechanic look at. */
export function mechanicChecks(report: CarReport | null, verdict: Verdict | null): string[] {
  const part = report && standoutPart(report);
  return [
    ...new Set([
      ...(verdict?.findings.flatMap(({ mechanic }) => mechanic ?? []) ?? []),
      ...(part ? [`How ${partName(part.part).endsWith("s") ? "are" : "is"} the ${partName(part.part)}? It drew more complaints than any other part of this model.`] : []),
      "Is anything leaking, badly worn or rusted?",
      "What would you fix in the next year, and what would it cost?",
    ]),
  ];
}

/** Whether this model year drew clearly more or fewer complaints than the years around it. */
export function yearComparison(report: CarReport): string | null {
  const years = report.complaints?.years ?? [];
  const own = years.find(({ year }) => year === report.car.year);
  const others = years.filter(({ year }) => year !== report.car.year);
  if (!own || others.length < 2 || own.total + others.reduce((sum, { total }) => sum + total, 0) < 100) return null;
  const average = others.reduce((sum, { total }) => sum + total, 0) / others.length;
  if (own.total >= average * 1.5) return `The ${report.car.year} has drawn ${(own.total / average).toFixed(1)} times as many complaints as the average of the years around it.`;
  if (own.total <= average / 1.5) return `The ${report.car.year} has drawn fewer complaints than the years around it.`;
  return `The ${report.car.year} has drawn about as many complaints as the years around it.`;
}
