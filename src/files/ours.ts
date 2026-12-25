import { checkFacts } from "./check.ts";
import type { CheckedFacts } from "./facts.ts";
import { factsFrom, isSure, type MarkedPage, passedOver } from "./marks.ts";
import { FileProblem, isPicture, type OpenedFile } from "./open.ts";
import { chancesOf, joinPieces, type Labels, parts, placesOf, sortLabels, sureCore } from "./pieces.ts";

/** Our own model, ready to read. It runs on the person's own device, so nothing in their files is sent anywhere. */
export interface Reader {
  labels: Labels;
  /** Facts it's less sure of than this are left out. */
  floor: number;
  /** The most word pieces it can read at once. */
  longest: number;
  /** Cuts a text into word pieces. A `null` token is one of the model's own signs. */
  cut(text: string): { ids: number[]; tokens: (string | null)[] };
  /** One score for every label, for every piece. */
  score(ids: number[]): Promise<Float32Array>;
}

/** Opens the model from its files: reader.json, config.json, tokenizer.json, tokenizer_config.json and model.onnx. */
export async function openReader(get: (file: string) => Promise<Uint8Array>): Promise<Reader> {
  const json = async (file: string) => JSON.parse(new TextDecoder().decode(await get(file)));
  const [{ InferenceSession, Tensor }, { Tokenizer }, settings, config, words, wordSettings, model] = await Promise.all([
    import("onnxruntime-web/wasm"),
    import("@huggingface/tokenizers"),
    json("reader.json"),
    json("config.json"),
    json("tokenizer.json"),
    json("tokenizer_config.json"),
    get("model.onnx"),
  ]);
  const session = await InferenceSession.create(model, { executionProviders: ["wasm"] });
  const tokenizer = new Tokenizer(words, wordSettings);
  const added = new Map<number, { special: boolean; content: string }>(words.added_tokens.map((token: { id: number }) => [token.id, token]));
  // Runs of spaces are pieces of their own, written as they are. Every other piece is spelled in visible letters, one for each byte.
  const spelled = (content: string) => "x".repeat(new TextEncoder().encode(content).length);
  const names = Object.keys(config.id2label).map((_, at) => config.id2label[at] as string);
  return {
    labels: sortLabels(names),
    floor: settings.floor,
    longest: settings.longest,
    cut(text) {
      const { ids, tokens } = tokenizer.encode(text);
      return {
        ids,
        tokens: ids.map((id, at) => {
          const own = added.get(id);
          return own ? (own.special ? null : spelled(own.content)) : tokens[at]!;
        }),
      };
    },
    async score(ids) {
      const shape = [1, ids.length];
      const answer = await session.run({
        input_ids: new Tensor("int64", BigInt64Array.from(ids, BigInt), shape),
        attention_mask: new Tensor("int64", new BigInt64Array(ids.length).fill(1n), shape),
      });
      return answer.logits!.data as Float32Array;
    },
  };
}

/** Marks the facts on one page, and says what kind of paper it is. */
export async function markPage({ labels, floor, longest, cut, score }: Reader, page: string): Promise<Pick<MarkedPage, "text" | "kind" | "marks">> {
  // Some files spell é as two letters. The model learned it as one.
  const text = page.normalize("NFC");
  const marks: MarkedPage["marks"] = [];
  let kind = "";
  let from = 0;
  for (const part of parts(text, longest, (words) => cut(words).ids.length)) {
    const { ids, tokens } = cut(part);
    const scores = await score(ids);
    const each = labels.names.length;
    if (!kind) {
      const first = labels.names.flatMap((name, at) => (name.startsWith("kind:") ? [{ name, score: scores[at]! }] : []));
      kind = first.reduce((best, one) => (one.score > best.score ? one : best)).name.slice("kind:".length);
    }
    const chances = ids.map((_, at) => chancesOf(scores.subarray(at * each, (at + 1) * each)));
    for (const mark of joinPieces(part, placesOf(part, tokens), chances, labels)) {
      const kept = isSure(mark, part.slice(mark.start, mark.end), floor) ? mark : sureCore(mark, floor);
      if (kept) marks.push({ label: kept.label, start: kept.start + from, end: kept.end + from });
    }
    from += part.length;
  }
  return { text, kind, marks };
}

/** Reads files with our own model. It can't read pictures, and it can only point at words that are there. */
export async function readWithOurs(reader: Reader, files: OpenedFile[], onPage?: (done: number, of: number) => void): Promise<CheckedFacts> {
  const pages = files.flatMap((file, at) => (file.across ?? file.pages).flatMap((text, page) => (isPicture(file, page) ? [] : [{ file: at + 1, page: page + 1, text }])));
  if (pages.length === 0) throw new FileProblem("Our own reader can only read text, and these files are pictures. Use one of the other readers for them.");
  const marked: MarkedPage[] = [];
  for (const { text, ...where } of pages) {
    marked.push({ ...where, ...(await markPage(reader, text)) });
    onPage?.(marked.length, pages.length);
  }
  const facts = factsFrom(marked, files);
  // A page that was skipped could be the one that matters, so the person has to hear about it.
  facts.files.forEach((said, at) => {
    const skipped = files[at]!.pages.flatMap((_, page) => (isPicture(files[at]!, page) ? [page + 1] : []));
    if (!said.problem && skipped.length > 0) said.problem = `${skipped.length === 1 ? `Page ${skipped[0]} is a picture` : `Pages ${skipped.join(", ")} are pictures`}. Our own reader can only read pages that hold text.`;
  });
  const lines = marked.flatMap(({ file, page, text, marks }) => passedOver(text, marks).map((quote) => ({ file, page, quote, proof: "found" as const })));
  return { ...checkFacts(facts, files), ...(lines.length > 0 && { passedOver: lines }) };
}
