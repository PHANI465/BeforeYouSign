import type { OpenedFile } from "../../src/files/open.ts";
import { LIMITS, type OpenQuestion, type SecondAnswer } from "../../src/files/questions.ts";
import type { SecondRequest } from "../../src/files/second.ts";
import type { SecondReply } from "../api/second/route.ts";

/** Where asking the second AI has got to. */
export type Second = null | { asking: true } | { problem: string } | { answers: { question: OpenQuestion; answer: SecondAnswer }[] };

const UNSURE: SecondAnswer = { option: null, quote: "", proof: "missing" };

/** One page, as text or as a photo. A scanned page inside a PDF can't be taken out here, so that gives null. */
export function pageToSend(file: OpenedFile, { page, quote }: { page: number; quote: string }, picture: boolean, encode: (data: Uint8Array) => string): SecondRequest["pages"][number] | null {
  if (picture) return file.type.startsWith("image/") ? { picture: `data:${file.type};base64,${encode(file.data)}` } : null;
  const text = (file.across ?? file.pages)[page - 1] ?? "";
  if (text.trim() === "") return null;
  // A text file is one long page, so a very long one is cut around the words in question.
  const at = Math.max(0, text.indexOf(quote.slice(0, 40)));
  const from = text.length <= LIMITS.text ? 0 : Math.max(0, Math.min(at - LIMITS.text / 2, text.length - LIMITS.text));
  return { text: text.slice(from, from + LIMITS.text) };
}

export async function askSecond(files: File[], questions: OpenQuestion[]): Promise<Second> {
  try {
    const [{ isPicture, openFiles }, { base64 }] = await Promise.all([import("../../src/files/open.ts"), import("../../src/files/ask.ts")]);
    const opened = await openFiles(await Promise.all(files.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) }))));
    const pages: SecondRequest["pages"] = [];
    const places = new Map<string, number>();
    const asked: { question: OpenQuestion; page: number }[] = [];
    for (const question of questions) {
      const { source } = question;
      const place = `${source.file} ${source.page}`;
      const file = opened[source.file - 1];
      if (!places.has(place)) {
        const page = file && pageToSend(file, source, isPicture(file, source.page - 1), base64);
        if (!page) continue;
        places.set(place, pages.push(page) - 1);
      }
      asked.push({ question, page: places.get(place)! });
    }
    if (asked.length === 0) return { answers: questions.map((question) => ({ question, answer: UNSURE })) };
    const body: SecondRequest = { pages, questions: asked.map(({ question: { about, options, words }, page }) => ({ about, options, words, page })) };
    const response = await fetch("/api/second", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (response.status === 413) return { problem: "Those pages are too big to send. Look at the words yourself." };
    const reply = (await response.json()) as SecondReply;
    if (!reply.ok) return { problem: reply.problem };
    return { answers: questions.map((question) => ({ question, answer: reply.answers[asked.findIndex((one) => one.question === question)] ?? UNSURE })) };
  } catch {
    return { problem: "The question didn't go through. Check your connection and try again." };
  }
}
