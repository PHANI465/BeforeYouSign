// Counts how often the site's simple rules pick the right reader when two saved models disagree.
//   npx tsx training/settle.mts <marks.jsonl from marks.py> <one model> <another model> [odd | even: only half of the papers] [how many mistakes to print, or -20 for 20 that are left open]
import { disagreements } from "./known.mts";

const [, , path, one, other, half, print = "0"] = process.argv;
const counts = new Map<string, { differences: number; settled: number; right: number }>();
let left = Number(print);
for (const { found, right } of disagreements(path!, one!, other!, half)) {
  for (const [at, { about, answers, ruling }] of found.entries()) {
    const good = ruling !== null && ruling.backs.join() === right[at]!.join();
    for (const name of [about, "All"]) {
      const count = counts.get(name) ?? { differences: 0, settled: 0, right: 0 };
      counts.set(name, { differences: count.differences + 1, settled: count.settled + Number(ruling !== null), right: count.right + Number(good) });
    }
    if (left < 0 ? !ruling && left++ : ruling && !good && left-- > 0) console.log(JSON.stringify({ about, answers: answers.map(({ reader, says, source }) => [reader, says, source?.quote]), backs: ruling?.backs, right: right[at], why: ruling?.why }));
  }
}
const share = (part: number, of: number) => (of ? `${((100 * part) / of).toFixed(1)}%` : "-");
for (const [name, { differences, settled, right }] of counts) console.log(`${name.padEnd(20)} ${String(differences).padStart(5)} differences, settled ${share(settled, differences).padStart(6)}, right ${share(right, settled).padStart(6)} (${settled - right} wrong)`);
