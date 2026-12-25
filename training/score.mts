// Scores saved marks as the site would show them: with its own rules for dates, numbers and urgency, and its check that every quote is in the file.
//   npx tsx training/score.mts <marks.jsonl from marks.py> [how sure a mark has to be]
import { readFileSync } from "node:fs";
import { checkFacts } from "../src/files/check.ts";
import { factsFrom, isSure, type Mark } from "../src/files/marks.ts";
import type { OpenedFile } from "../src/files/open.ts";

type Fact = { field: string; value: unknown; start: number; end: number };
type Paper = { pile: string; photo: boolean; kind: string; text: string; facts: Fact[]; marks: Record<string, { kind: string; facts: [number, number, string, number][] }> };
const FIELDS = ["vins", "mileage", "price", "owners", "titles", "accidents", "repairs", "problems", "claims", "warranty"] as const;

/** What a person would see for a fact, without the words it came from. */
const seen: Record<(typeof FIELDS)[number], (fact: any) => string> = {
  vins: (f) => f.vin,
  mileage: (f) => `${f.reading} ${f.unit} ${f.date}`,
  price: (f) => `${f.dollars}`,
  owners: (f) => `${f.count}`,
  titles: (f) => `${f.kind} ${f.date}`,
  accidents: (f) => `${f.severity} ${f.date}`,
  repairs: (f) => `${f.part} ${f.date}`,
  problems: (f) => `${f.part}${f.urgent ? " now" : ""}`,
  claims: (f) => f.about,
  warranty: (f) => f.kind,
};

function labelOf({ field, value }: Fact): string {
  if (typeof value !== "object" || value === null || field === "mileage") return field;
  const { part, kind, severity, about, urgent } = value as Record<string, unknown>;
  return `${field}:${part ?? kind ?? severity ?? about}${urgent ? ":now" : ""}`;
}

function shown(paper: Paper, kind: string, marks: Mark[], right?: Fact[]) {
  const file = { name: "paper", type: "text/plain", data: new Uint8Array(), pages: [paper.text] } as unknown as OpenedFile;
  const facts = factsFrom([{ file: 1, page: 1, text: paper.text, kind, marks }], [file]);
  // The right answers are known, so no rule may change them.
  const values = (field: string) => right?.filter((fact) => fact.field === field).map(({ value }) => value as never) ?? [];
  values("problems").forEach(({ urgent }, at) => (facts.problems[at]!.urgent = urgent));
  values("titles").forEach(({ kind }, at) => (facts.titles[at]!.kind = kind));
  const checked = checkFacts(facts, [file]);
  return Object.fromEntries(FIELDS.map((field) => [field, (checked[field] as { proof: string }[]).filter(({ proof }) => proof === "found").map(seen[field])]));
}

const floor = Number(process.argv[3] ?? 0.9);
const counts = new Map<string, { facts: number; answers: number; right: number }>();
const whole = new Map<string, { papers: number; perfect: number }>();
for (const line of readFileSync(process.argv[2]!, "utf8").trim().split("\n")) {
  const paper: Paper = JSON.parse(line);
  // A photo's text is full of misread letters, so its right answers can't be read from it.
  if (paper.photo) continue;
  const want = shown(paper, paper.kind, paper.facts.map((fact) => ({ label: labelOf(fact), start: fact.start, end: fact.end })), paper.facts);
  for (const [model, { kind, facts }] of Object.entries(paper.marks)) {
    const got = shown(paper, kind, facts.filter(([start, end, label, sure]) => isSure({ label, sure }, paper.text.slice(start, end), floor)).map(([start, end, label]) => ({ label, start, end })));
    let perfect = true;
    for (const field of FIELDS) {
      const left = [...got[field]!];
      const right = want[field]!.filter((one) => left.includes(one) && left.splice(left.indexOf(one), 1)).length;
      if (right < want[field]!.length || left.length > 0) perfect = false;
      for (const key of [`${paper.pile} ${model} ${field}`, `${paper.pile} ${model} all`]) {
        const count = counts.get(key) ?? { facts: 0, answers: 0, right: 0 };
        counts.set(key, { facts: count.facts + want[field]!.length, answers: count.answers + got[field]!.length, right: count.right + right });
      }
    }
    const key = `${paper.pile} ${model}`;
    const { papers, perfect: before } = whole.get(key) ?? { papers: 0, perfect: 0 };
    whole.set(key, { papers: papers + 1, perfect: before + Number(perfect) });
  }
}
const share = (part: number, of: number) => (of ? ((100 * part) / of).toFixed(1) : "-");
for (const [key, { papers, perfect }] of [...whole].sort()) {
  console.log(`\n${key}: ${share(perfect, papers)}% of ${papers} papers without a mistake`);
  for (const field of ["all", ...FIELDS]) {
    const { facts, answers, right } = counts.get(`${key} ${field}`)!;
    console.log(`  ${field.padEnd(10)} found ${share(right, facts).padStart(5)}  correct ${share(right, answers).padStart(5)}  of ${facts}`);
  }
}
