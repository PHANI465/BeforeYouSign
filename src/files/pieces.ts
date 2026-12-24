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

const EDGE = " \n\t.,:|-";

/** Joins labelled pieces into marked words. It has to match spans() in training/train.py, which the model is tested with. */
export function joinPieces(text: string, places: Place[], labels: string[]): Mark[] {
  const found: Mark[] = [];
  for (let i = 1; i < places.length; i++) {
    let [start, end] = places[i]!;
    const label = labels[i]!;
    if (start === end || label[1] !== "-") continue;
    while (start < end - 1 && /\s/.test(text[start]!)) start++;
    const kind = label.slice(2);
    const last = found.at(-1);
    if (label[0] === "B" || !last || last.label !== kind || text.slice(last.end, start).trim() !== "") found.push({ label: kind, start, end });
    else last.end = end;
  }
  return found.flatMap(({ label, start, end }) => {
    while (start < end && EDGE.includes(text[start]!)) start++;
    while (end > start && EDGE.includes(text[end - 1]!)) end--;
    return start < end ? [{ label, start, end }] : [];
  });
}
