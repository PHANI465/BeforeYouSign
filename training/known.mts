// Lets two saved models disagree on made-up papers, and says who is right, which is known because the papers were made with their answers.
import { readFileSync } from "node:fs";
import { checkFacts } from "../src/files/check.ts";
import { type Difference, differences, type ReaderId, RULES } from "../src/files/differ.ts";
import type { CheckedFacts } from "../src/files/facts.ts";
import { factsFrom, isSure, type Mark } from "../src/files/marks.ts";
import type { OpenedFile } from "../src/files/open.ts";

type Fact = { field: string; value: any; start: number; end: number };
export type Paper = { id: string; photo: boolean; kind: string; text: string; facts: Fact[]; marks: Record<string, { kind: string; facts: [number, number, string, number][] }> };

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

/** Every paper that two models read differently. `right` lists the readers who were right about each difference, which can be nobody. */
export function* disagreements(path: string, one: string, other: string, half?: string): Generator<{ paper: Paper; found: Difference[]; right: ReaderId[][] }> {
  for (const [at, text] of readFileSync(path, "utf8").trim().split("\n").entries()) {
    if (half && at % 2 !== (half === "odd" ? 1 : 0)) continue;
    const paper: Paper = JSON.parse(text);
    if (paper.photo) continue;
    const truth = read(paper, paper.kind, paper.facts.map((fact) => ({ label: labelOf(fact), start: fact.start, end: fact.end })), paper.facts);
    const reading = (model: string, reader: ReaderId) => {
      const { kind, facts } = paper.marks[model]!;
      const sure = facts.filter(([start, end, label, sure]) => isSure({ label, sure }, paper.text.slice(start, end), 0.9));
      return { reader, facts: read(paper, kind, sure.map(([start, end, label]) => ({ label, start, end }))) };
    };
    const readings = [reading(one, "ours"), reading(other, "free")];
    const found = differences(readings).differences;
    const right = found.map(({ about, answers }) => {
      const [key, rule] = Object.entries(RULES).find(([, rule]) => rule.about === about) as [keyof typeof RULES, any];
      const known = truth[key] as any[];
      const items = answers.map(({ reader, source, says }) => {
        const facts = readings.find((reading) => reading.reader === reader)!.facts[key] as any[];
        return facts.find((item) => source && item.quote === source.quote && rule.say(item) === says) ?? null;
      });
      const inTruth = items.some((item) => item && known.some((fact) => rule.same(fact, item)));
      return answers.filter((_, i) => (items[i] ? known.some((fact) => rule.same(fact, items[i]) && (rule.agree?.(fact, items[i]) ?? true)) : !inTruth)).map(({ reader }) => reader);
    });
    if (found.length > 0) yield { paper, found, right };
  }
}
