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
}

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

/** Works out what a file is from its contents, not its name, and gets the text out of it. */
export async function openFile(name: string, data: Uint8Array): Promise<OpenedFile> {
  if (data.length === 0) throw new FileProblem(`${name} is empty.`);
  const type = typeOf(data);
  if (type === "application/pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    try {
      // The library takes over the bytes it is given, so it gets a copy.
      const { text } = await extractText(await getDocumentProxy(data.slice()), { mergePages: false });
      return { name, type, data, pages: text };
    } catch {
      throw new FileProblem(`${name} couldn't be opened. It may be damaged or locked with a password.`);
    }
  }
  if (type) return { name, type, data, pages: [""] };
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    text = "\0";
  }
  if (text.includes("\0")) throw new FileProblem(`${name} isn't a PDF, a JPG, PNG or WebP picture, or a text file.`);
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
