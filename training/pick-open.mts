// Picks the disagreements that the site's simple rules leave open, for training/second.mts to ask another AI about.
//   npx tsx training/pick-open.mts <marks.jsonl> <where to save> <how many papers per kind of question> <a word to shuffle by> [papers to leave out: an earlier file]
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { openQuestions } from "../src/files/questions.ts";
import { disagreements } from "./known.mts";

const [, , path, save, many, word, before] = process.argv;
const PAIRS = [["small", "bigger"], ["taught", "bigger"], ["final", "bigger"], ["small", "final"]] as const;
const used = new Set(before ? readFileSync(before, "utf8").trim().split("\n").map((line) => JSON.parse(line).id) : []);
const papers = new Map<string, object & { id: string; questions: { about: string }[] }>();
for (const [one, other] of PAIRS) {
  for (const { paper, found, right } of disagreements(path!, one, other)) {
    if (used.has(paper.id) || papers.has(paper.id)) continue;
    const questions = openQuestions(found).map(({ at, about, options, words, readers }) => {
      const good = options.flatMap((_, i) => (readers[i]!.some((reader) => right[at]!.includes(reader)) ? [i] : []));
      // When the page doesn't say how bad a crash was, neither "minor" nor "severe" is wrong, but the only honest answer is that it can't be told.
      return { about, options, words, right: good.length === 1 ? good : [null, -1] };
    });
    if (questions.length > 0) papers.set(paper.id, { id: paper.id, text: paper.text, questions });
  }
}
const order = (id: string) => createHash("sha256").update(`${word} ${id}`).digest("hex");
const mixed = [...papers.values()].sort((a, b) => (order(a.id) < order(b.id) ? -1 : 1));
const counts = new Map<string, number>();
const picked = mixed.filter(({ questions }) => {
  if (!questions.some(({ about }) => (counts.get(about) ?? 0) < Number(many))) return false;
  for (const { about } of questions) counts.set(about, (counts.get(about) ?? 0) + 1);
  return true;
});
writeFileSync(save!, `${picked.map((paper) => JSON.stringify(paper)).join("\n")}\n`);
const all = mixed.flatMap(({ questions }) => questions);
for (const about of new Set(all.map(({ about }) => about))) console.log(about.padEnd(20), `${all.filter((q) => q.about === about).length} open, ${counts.get(about) ?? 0} picked`);
console.log(`${picked.length} papers, ${picked.reduce((sum, { questions }) => sum + questions.length, 0)} questions`);
