import sizes from "../../scripts/reader.json";
import { FileProblem, type OpenedFile } from "../../src/files/open.ts";
import { openReader, type Reader, readWithOurs } from "../../src/files/ours.ts";
import type { FromWorker } from "./onDevice.ts";

const FOLDER = `${self.location.origin}/reader/1`;
const say = (message: FromWorker) => self.postMessage(message);
let opening: Promise<Reader> | null = null;

/** Downloads one of the reader's files. The model is by far the biggest, so it's the one worth counting. */
async function download(file: string): Promise<Uint8Array> {
  const response = await fetch(`${FOLDER}/${file}`);
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  if (file !== "model.onnx" || !response.body) return new Uint8Array(await response.arrayBuffer());
  // The server compresses it on the way and doesn't say how big it is, so the size has to be known here.
  const size = sizes[file].bytes;
  const data = new Uint8Array(size);
  let at = 0;
  let told = -1;
  const pieces = response.body.getReader();
  for (let piece = await pieces.read(); !piece.done; piece = await pieces.read()) {
    data.set(piece.value, at);
    at += piece.value.length;
    const share = Math.floor((at / size) * 20) * 5;
    if (share > told) say({ step: `downloading, ${(told = share)}% done` });
  }
  if (at !== size) throw new Error(`${file}: ${at} of ${size} bytes`);
  return data;
}

self.onmessage = async ({ data: files }: MessageEvent<OpenedFile[]>) => {
  try {
    // A failed start can be tried again.
    opening ??= openReader(download).catch((error) => {
      opening = null;
      throw error;
    });
    const reader = await opening;
    say({ facts: await readWithOurs(reader, files, (done, of) => say({ step: `read ${done} of ${of} ${of === 1 ? "page" : "pages"}` })) });
  } catch (error) {
    say({ problem: error instanceof FileProblem ? error.message : "It couldn't start on this device. Check your connection and try again, or choose another reader." });
  }
};
