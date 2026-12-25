// Lets two saved models disagree on papers whose right answers are known, and counts how often the site's simple rules pick the right one.
//   npx tsx training/settle.mts <marks.jsonl from marks.py> <one model> <another model> [odd | even: only half of the papers] [how many mistakes to print, or -20 for 20 that are left open]
import { readFileSync } from "node:fs";
import { checkFacts } from "../src/files/check.ts";
import { differences, type ReaderId, RULES } from "../src/files/differ.ts";
import type { CheckedFacts } from "../src/files/facts.ts";
import { factsFrom, isSure, type Mark } from "../src/files/marks.ts";
import type { OpenedFile } from "../src/files/open.ts";

type Fact = { field: string; value: any; start: number; end: number };
type Paper = { photo: boolean; kind: string; text: string; facts: Fact[]; marks: Record<string, { kind: string; facts: [number, number, string, number][] }> };

const [, , path, one, other, half, print = "0"] = process.argv;
const labelOf = ({ field, value }: Fact) =>
  typeof value !== "object" || value === null || field === "mileage" ? field : `${field}:${value.part ?? value.kind ?? value.severity ?? value.about}${value.urgent ? ":now" : ""}`;

function read(paper: Paper, kind: string, marks: Mark[], right?: Fact[]): CheckedFacts {
  const file = { name: "paper", type: "text/plain", data: new Uint8Array(), pages: [paper.text] } as OpenedFile;
  const facts = factsFrom([{ file: 1, page: 1, text: paper.text, kind, marks }], [file]);
  // The right answers are known, so no rule may change them.
  const values = (field: string) => right?.filter((fact) => fact.field === field).map(({ value }) => value) ?? [];
  values("problems").forEach(({ urgent }, at) => (facts.problems[at]!.urgent = urgent));
  values("titles").forEach(({ kind }, at) => (facts.titles[at]!.kind = kind));
  return checkFacts(facts, [file]);
}

const counts = new Map<string, { differences: number; settled: number; right: number }>();
let left = Number(print);
for (const [at, text] of readFileSync(path!, "utf8").trim().split("\n").entries()) {
  if (half && at % 2 !== (half === "odd" ? 1 : 0)) continue;
  const paper: Paper = JSON.parse(text);
  if (paper.photo) continue;
  const truth = read(paper, paper.kind, paper.facts.map((fact) => ({ label: labelOf(fact), start: fact.start, end: fact.end })), paper.facts);
  const reading = (model: string, reader: ReaderId) => {
    const { kind, facts } = paper.marks[model]!;
    const sure = facts.filter(([start, end, label, sure]) => isSure({ label, sure }, paper.text.slice(start, end), 0.9));
    return { reader, facts: read(paper, kind, sure.map(([start, end, label]) => ({ label, start, end }))) };
  };
  const readings = [reading(one!, "ours"), reading(other!, "free")];
  for (const { about, answers, ruling } of differences(readings).differences) {
    const [key, rule] = Object.entries(RULES).find(([, rule]) => rule.about === about) as [keyof typeof RULES, any];
    const known = truth[key] as any[];
    const items = answers.map(({ reader, source, says }) => {
      const facts = readings.find((reading) => reading.reader === reader)!.facts[key] as any[];
      return facts.find((item) => source && item.quote === source.quote && rule.say(item) === says) ?? null;
    });
    const inTruth = items.some((item) => item && known.some((fact) => rule.same(fact, item)));
    const right = answers.filter((_, i) => (items[i] ? known.some((fact) => rule.same(fact, items[i]) && (rule.agree?.(fact, items[i]) ?? true)) : !inTruth)).map(({ reader }) => reader);
    const good = ruling !== null && ruling.backs.join() === right.join();
    for (const name of [about, "All"]) {
      const count = counts.get(name) ?? { differences: 0, settled: 0, right: 0 };
      counts.set(name, { differences: count.differences + 1, settled: count.settled + Number(ruling !== null), right: count.right + Number(good) });
    }
    if (left < 0 ? !ruling && /price|Warranty|Title|Accident|Mileage/.test(about) && left++ : ruling && !good && left-- > 0) console.log(JSON.stringify({ about, answers: answers.map(({ reader, says, source }) => [reader, says, source?.quote]), backs: ruling?.backs, right, why: ruling?.why }));
  }
}
const share = (part: number, of: number) => (of ? `${((100 * part) / of).toFixed(1)}%` : "-");
for (const [name, { differences, settled, right }] of counts) console.log(`${name.padEnd(20)} ${String(differences).padStart(5)} differences, settled ${share(settled, differences).padStart(6)}, right ${share(right, settled).padStart(6)} (${settled - right} wrong)`);
