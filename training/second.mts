// Asks the second AI about disagreements whose right answers are known, and says how often it was right. It costs money, so it stops at a limit.
// It needs a Vercel token in VERCEL_OIDC_TOKEN, which Vercel gives to its own builds, so it runs as the build of a one-off deployment.
//   node second.mjs <most to spend, in dollars> <questions from pick-open.mts> [more questions...]
import { readFileSync } from "node:fs";
import { type Counter, costOfTokens, reserve } from "../src/files/budget.ts";
import { TurnedAway } from "../src/files/free.ts";
import { type About, LIMITS, type SecondAnswer } from "../src/files/questions.ts";
import { askSecond } from "../src/files/second.ts";

type Paper = { id: string; text?: string; picture?: string; questions: { about: About; options: string[]; words: string[]; right: (number | null)[] }[] };
const [, , most, ...paths] = process.argv;
const limit = Math.round(Number(most) * 1_000_000);
const token = process.env.VERCEL_OIDC_TOKEN;
if (!token || !(limit > 0 && limit <= 500_000)) throw new Error("It needs a token and a limit of at most $0.50.");

let total = 0;
const counter: Counter = { add: async (_, amount) => (total += amount) };
const used = { input: 0, output: 0, requests: 0 };
const ask: typeof fetch = async (url, options) => {
  const response = await fetch(url, options);
  used.requests++;
  const { usage, output } = (await response
    .clone()
    .json()
    .catch(() => ({}))) as { usage?: { input_tokens: number; output_tokens: number }; output?: { type: string; content?: { text?: string }[] }[] };
  // What it said before the site checked its quotes. These papers are made up, so their words can be printed.
  if (usage) console.log(`SAID ${output?.filter(({ type }) => type === "message").map(({ content }) => content?.map(({ text }) => text).join("")).join("").replace(/\s+/g, " ")}`);
  used.input += usage?.input_tokens ?? 0;
  used.output += usage?.output_tokens ?? 0;
  return response;
};

const waiting: Paper[] = paths.flatMap((path) => readFileSync(path, "utf8").trim().split("\n").map((line) => JSON.parse(line)));
const counts = new Map<string, { asked: number; right: number; unsure: number; wrong: number }>();

async function answersFor(papers: Paper[]): Promise<SecondAnswer[] | null> {
  const request = {
    pages: papers.map(({ text, picture }) => (picture ? { picture } : { text: text! })),
    questions: papers.flatMap(({ questions }, page) => questions.map(({ about, options, words }) => ({ about, options, words, page }))),
  };
  for (const wait of [30, 60, 0]) {
    try {
      return await askSecond(token!, request, (most) => reserve(counter, most, "test", limit), ask);
    } catch (error) {
      console.log(`FAILED ${papers.map(({ id }) => id).join(" ")} ${error instanceof TurnedAway ? error.message : error}`);
      // Only being told to slow down is worth another try, because nothing was spent.
      if (!(error instanceof TurnedAway && error.status === 429)) return null;
      await new Promise((resolve) => setTimeout(resolve, wait * 1_000));
    }
  }
  return null;
}

/** As many papers as go in one request here. The site also sends all of a car's pages together. */
const TOGETHER = 5;
/** The free credit allows about five requests a minute. */
const GAP = 12_000;

async function work() {
  while (waiting.length > 0) {
    const papers: Paper[] = [];
    let questions = 0;
    while (waiting[0] && papers.length < TOGETHER && questions + waiting[0].questions.length <= LIMITS.questions) {
      questions += waiting[0].questions.length;
      papers.push(waiting.shift()!);
    }
    const started = Date.now();
    const answers = await answersFor(papers);
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    const asked = papers.flatMap(({ id, questions }) => questions.map((question) => ({ id, ...question })));
    for (const [i, { id, about, options, right }] of asked.entries()) {
      if (!answers) break;
      const { option, quote } = answers[i]!;
      const result = right.includes(option) ? "right" : option === null ? "unsure" : "wrong";
      for (const name of [about, "All"]) {
        const count = counts.get(name) ?? { asked: 0, right: 0, unsure: 0, wrong: 0 };
        count.asked++;
        count[result]++;
        counts.set(name, count);
      }
      console.log(`ANSWER ${JSON.stringify({ id, about, result, option, right, quote, options, seconds })}`);
    }
    if (waiting.length > 0) await new Promise((resolve) => setTimeout(resolve, Math.max(0, GAP - (Date.now() - started))));
  }
}

const credit = async () => {
  const response = await fetch("https://ai-gateway.vercel.sh/v1/credits", { headers: { authorization: `Bearer ${token}` } });
  const { balance, total_used } = (await response.json().catch(() => ({}))) as { balance?: string; total_used?: string };
  return `credit left ${balance ?? "not known"}, used so far ${total_used ?? "not known"}`;
};

console.log(`Before: ${await credit()}`);
await work();
console.log(`After: ${await credit()}`);

for (const [name, { asked, right, unsure, wrong }] of counts) console.log(`${name.padEnd(20)} ${asked} asked, ${right} right, ${unsure} unsure, ${wrong} wrong`);
const cost = costOfTokens(used.input, used.output, { input: 1.5, output: 7.5 });
console.log(`${used.requests} requests, ${used.input} tokens in, ${used.output} out: $${(cost / 1_000_000).toFixed(4)}. Counted $${(total / 1_000_000).toFixed(4)}.`);
