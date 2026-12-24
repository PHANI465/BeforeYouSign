export const MAX_FILES = 8;
export const MAX_PAGES = 30;
/** Vercel accepts at most 4.5 MB in one request, including the wrapping around the files. */
export const MAX_BYTES = 4_000_000;

export interface OpenedFile {
  name: string;
  type: "application/pdf" | "image/jpeg" | "image/png" | "image/webp" | "text/plain";
  data: Uint8Array;
  /** The text of each page. An empty page is a picture of a page. */
  pages: string[];
  /** For a PDF, each page's text again, read straight across. In a table, a cell that wraps puts the two in a different order. */
  across?: string[];
  /** For a PDF, which pages are pictures even though they hold some text, such as a scanning app's stamp. */
  pictures?: boolean[];
}

/** Whether only a person can check what a page says. */
export const isPicture = ({ pages, pictures }: OpenedFile, page: number) => pages[page]?.trim() === "" || pictures?.[page] === true;

/** A problem with what the person sent, worded for them. */
export class FileProblem extends Error {}

const startsWith = (data: Uint8Array, bytes: number[], at = 0) => bytes.every((byte, i) => data[at + i] === byte);

function typeOf(data: Uint8Array): OpenedFile["type"] | null {
  if (startsWith(data, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (startsWith(data, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (startsWith(data, [0x52, 0x49, 0x46, 0x46]) && startsWith(data, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

/** Some downloads put a few stray bytes before a PDF. Readers have to look for its start in the first 1,024 bytes. */
function withoutStrayStart(data: Uint8Array): Uint8Array {
  for (let at = 1; at < Math.min(data.length, 1024); at++) if (startsWith(data, [0x25, 0x50, 0x44, 0x46, 0x2d], at)) return data.slice(at);
  return data;
}

/** The text in a file, or null if it isn't a text file. Windows still saves some in older formats. */
function textIn(data: Uint8Array): string | null {
  const wide = startsWith(data, [0xff, 0xfe]) ? "utf-16le" : startsWith(data, [0xfe, 0xff]) ? "utf-16be" : null;
  try {
    const text = new TextDecoder(wide ?? "utf-8", { fatal: true }).decode(data);
    return text.includes("\0") ? null : text;
  } catch {
    const text = new TextDecoder("windows-1252").decode(data);
    // Any bytes at all can be read this way, but real text has no control characters.
    return wide || /[\0-\x08\x0e-\x1f\x7f-\x9f]/.test(text) ? null : text;
  }
}

interface Piece {
  str: string;
  x: number;
  y: number;
  height: number;
}

/** Puts the pieces of a page in the order an eye would read them: line by line, each from left to right. */
export function readAcross(pieces: Piece[]): string {
  const lines: Piece[][] = [];
  for (const piece of pieces.filter(({ str }) => str.trim() !== "").sort((a, b) => b.y - a.y)) {
    const line = lines.at(-1);
    // Bold or smaller words on a line can sit slightly higher or lower than the rest.
    if (line && line[0]!.y - piece.y < Math.max(line[0]!.height, piece.height) * 0.4) line.push(piece);
    else lines.push([piece]);
  }
  return lines.map((line) => line.sort((a, b) => a.x - b.x).map(({ str }) => str).join(" ")).join("\n");
}

/** Works out what a file is from its contents, not its name, and gets the text out of it. */
export async function openFile(name: string, sent: Uint8Array): Promise<OpenedFile> {
  if (sent.length === 0) throw new FileProblem(`${name} is empty.`);
  const data = typeOf(sent) ? sent : withoutStrayStart(sent);
  const type = typeOf(data);
  if (type === "application/pdf") {
    const { extractTextItems, getDocumentProxy, inspectPages } = await import("unpdf");
    try {
      // The library takes over the bytes it is given, so it gets a copy.
      const pdf = await getDocumentProxy(data.slice());
      const { items } = await extractTextItems(pdf);
      const pages = items.map((page) => page.map(({ str, hasEOL }) => str + (hasEOL ? "\n" : "")).join(""));
      const looks = await inspectPages(pdf);
      // A scan can also hold invisible text that a scanning app guessed, which may be wrong.
      const pictures = looks.pages.map(({ imageCoverage, textLength, invisibleTextLength }) => imageCoverage > 0.5 && textLength - invisibleTextLength < 200);
      return { name, type, data, pages, across: items.map(readAcross), pictures };
    } catch (error) {
      throw new FileProblem(
        error instanceof Error && error.name === "PasswordException"
          ? `${name} is locked with a password. Open it, save or print it as a new PDF, and send that one.`
          : `${name} couldn't be opened. It may be damaged, so try downloading it again.`,
      );
    }
  }
  if (type) return { name, type, data, pages: [""] };
  const text = textIn(data);
  if (text === null) throw new FileProblem(`${name} is a kind of file this site can't read. Save it as a PDF or a JPG, and send that.`);
  if (text.trim() === "") throw new FileProblem(`${name} is empty.`);
  return { name, type: "text/plain", data, pages: [text] };
}

export async function openFiles(files: { name: string; data: Uint8Array }[]): Promise<OpenedFile[]> {
  if (files.length === 0) throw new FileProblem("Choose at least one file.");
  if (files.length > MAX_FILES) throw new FileProblem(`Send ${MAX_FILES} files at most.`);
  if (files.reduce((sum, { data }) => sum + data.length, 0) > MAX_BYTES) throw new FileProblem("Those files are too big together. Send 4 MB at most.");
  const opened = await Promise.all(files.map(({ name, data }) => openFile(name, data)));
  if (opened.reduce((sum, { pages }) => sum + pages.length, 0) > MAX_PAGES) throw new FileProblem(`Those files have too many pages. Send ${MAX_PAGES} at most.`);
  return opened;
}
