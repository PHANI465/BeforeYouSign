import type { PartReport } from "./complaints.ts";
import type { Recall } from "./nhtsa.ts";
import type { CheckedFacts } from "../files/facts.ts";
import type { Verdict } from "../files/judge.ts";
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
  const { miles } = report;
  const recalls = typeof report.recalls === "string" ? report.recalls : carRecalls(report.recalls);
  const part = standoutPart(report);
  const list: string[] = [];
  if (typeof recalls === "string") list.push("Which recalls apply to this car, and were they fixed? Look up its VIN on NHTSA's site before you buy.");
  else if (recalls.length > 0) list.push(`Can you show that ${recalls.length === 1 ? "the recall was" : "all the recalls were"} fixed? Dealers do recall repairs for free.`);
  if (part) {
    const mostlyBefore = part.stillAhead !== null && part.stillAhead < part.withMileage / 2;
    list.push(
      miles !== null && mostlyBefore
        ? `${hasOrHave(part.part)} the ${partName(part.part)} ever been repaired or replaced? Most complaints came at a lower mileage than this car has.`
        : `${hasOrHave(part.part)} the ${partName(part.part)} ever been repaired or replaced, and is there a receipt?`,
    );
  }
  return list;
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
