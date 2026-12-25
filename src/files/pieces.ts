import type { Mark } from "./marks.ts";

/** Where one word piece starts and ends in the text. A piece that stands for no letters has both the same. */
export type Place = readonly [start: number, end: number];

const encoder = new TextEncoder();

/**
 * Where each word piece is in the text. The model's tokenizer spells every byte of the text as one visible letter, so the
 * pieces laid end to end are the text again. A `null` piece is one of the model's own signs, such as "the text starts here".
 */
export function placesOf(text: string, tokens: (string | null)[]): Place[] {
  const letterAt: number[] = [];
  let letter = 0;
  for (const sign of text) {
    for (let i = encoder.encode(sign).length; i > 0; i--) letterAt.push(letter);
    letter += sign.length;
  }
  letterAt.push(letter);
  let at = 0;
  const places = tokens.map((token): Place => {
    if (token === null) return [0, 0];
    const from = letterAt[at]!;
    at += [...token].length;
    // A piece can end inside a letter that takes several bytes. It then counts as holding the whole letter.
    let end = at;
    while (end < letterAt.length - 1 && letterAt[end] === letterAt[end - 1]) end++;
    return [from, letterAt[end]!];
  });
  if (at !== letterAt.length - 1) throw new Error("The word pieces don't add up to the text.");
  return places;
}

/** Splits a page that's too long to read at once, at the ends of lines. */
export function parts(text: string, longest: number, length: (text: string) => number): string[] {
  if (length(text) <= longest) return [text];
  const middle = Math.floor(text.length / 2);
  const cut = [text.lastIndexOf("\n", middle), text.indexOf("\n", middle), text.lastIndexOf(" ", middle)].find((at) => at > 0 && at < text.length - 1) ?? middle - 1;
  return [...parts(text.slice(0, cut + 1), longest, length), ...parts(text.slice(cut + 1), longest, length)];
}

const EDGE = " \n\t.,:;|-";

/** The model's labels, sorted into what they say (such as "accidents") and which kind it is (such as "minor"). */
export interface Labels {
  names: string[];
  groups: { name: string; members: number[]; begins: number[] }[];
}

export function sortLabels(names: string[]): Labels {
  const groups = new Map<string, Labels["groups"][number]>();
  names.forEach((label, at) => {
    const name = label[1] === "-" ? label.slice(2).split(":")[0]! : label;
    // Labels for the whole page, such as "kind:title", never belong to a word.
    if (label !== "nothing" && label[1] !== "-") return;
    const group = groups.get(name) ?? { name, members: [], begins: [] };
    group.members.push(at);
    if (label.startsWith("B-")) group.begins.push(at);
    groups.set(name, group);
  });
  return { names, groups: [...groups.values()] };
}

/** Turns a piece's scores into chances that add up to 1. */
export function chancesOf(scores: Float32Array): Float32Array {
  const most = scores.reduce((a, b) => Math.max(a, b), -Infinity);
  const raised = scores.map((score) => Math.exp(score - most));
  const total = raised.reduce((a, b) => a + b, 0);
  return raised.map((value) => value / total);
}

const sum = (chances: Float32Array, at: number[]) => at.reduce((total, i) => total + chances[i]!, 0);

/** One word piece of a fact, and how sure the model is that it belongs there. */
export interface Piece {
  start: number;
  end: number;
  sure: number;
}

/**
 * Joins pieces into marked words. The pieces of a fact first agree on what it is, such as an accident, and then decide
 * together which kind. It has to match spans() in training/train.py, which the model is tested with.
 */
export function joinPieces(text: string, places: Place[], chances: Float32Array[], { names, groups }: Labels): (Mark & { sure: number; pieces: Piece[] })[] {
  const found: { group: Labels["groups"][number]; start: number; end: number; at: number[]; sure: number; pieces: Piece[] }[] = [];
  for (let i = 1; i < places.length; i++) {
    let [start, end] = places[i]!;
    if (start === end) continue;
    while (start < end - 1 && /\s/.test(text[start]!)) start++;
    const each = groups.map((group) => sum(chances[i]!, group.members));
    const sure = Math.max(...each);
    const group = groups[each.indexOf(sure)]!;
    if (group.name === "nothing") continue;
    const last = found.at(-1);
    if (!last || last.group !== group || sum(chances[i]!, group.begins) > sure / 2 || text.slice(last.end, start).trim() !== "") found.push({ group, start, end, at: [i], sure, pieces: [{ start, end, sure }] });
    else {
      last.end = end;
      last.at.push(i);
      last.sure += sure;
      last.pieces.push({ start, end, sure });
    }
  }
  return found.flatMap(({ group, start, end, at, sure, pieces }) => {
    while (start < end && EDGE.includes(text[start]!)) start++;
    while (end > start && EDGE.includes(text[end - 1]!)) end--;
    if (start === end) return [];
    const kinds = new Map<string, number>();
    for (const label of group.members) {
      const kind = names[label]!.slice(2);
      kinds.set(kind, (kinds.get(kind) ?? 0) + at.reduce((total, i) => total + chances[i]![label]!, 0));
    }
    const [label] = [...kinds].reduce((best, kind) => (kind[1] > best[1] ? kind : best));
    return [{ label, start, end, sure: sure / at.length, pieces }];
  });
}

/**
 * The part of a fact that the model is sure of, when it's only unsure where the fact starts or ends. Without this, a doubtful
 * last sentence would hide a certain crash. On 351 papers it hadn't seen, this kept 8 more facts, and all 8 were right.
 */
export function sureCore({ label, pieces }: Mark & { pieces: Piece[] }, floor: number): Mark | null {
  // Half of a VIN or a price is a wrong VIN or price. Only facts told in words have a kind after their name.
  if (!label.includes(":")) return null;
  const from = pieces.findIndex(({ sure }) => sure >= floor);
  const core = pieces.slice(from, pieces.findLastIndex(({ sure }) => sure >= floor) + 1);
  if (from < 0 || core.length < 2 || core.reduce((total, { sure }) => total + sure, 0) / core.length < floor) return null;
  return { label, start: core[0]!.start, end: core.at(-1)!.end };
}
