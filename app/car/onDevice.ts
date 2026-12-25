import type { CheckedFacts } from "../../src/files/facts.ts";
import { FileProblem, type OpenedFile, openFiles } from "../../src/files/open.ts";
import type { FilesAnswer } from "../api/files/route.ts";

export type FromWorker = { step: string } | { facts: CheckedFacts } | { problem: string };
let worker: Worker | null = null;

/** Reads files with the site's own model, on this device. It works in the background, so the page doesn't freeze. */
export async function readOnDevice(files: File[], onStep: (step: string) => void): Promise<FilesAnswer> {
  let opened: OpenedFile[];
  try {
    // The PDF library doesn't work in the background, so files are opened here.
    opened = await openFiles(await Promise.all(files.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) }))));
  } catch (error) {
    return { ok: false, problem: error instanceof FileProblem ? error.message : "Those files couldn't be opened." };
  }
  worker ??= new Worker(new URL("./reader.worker.ts", import.meta.url), { type: "module" });
  const reader = worker;
  return new Promise((done) => {
    reader.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if ("step" in data) onStep(data.step);
      else done("facts" in data ? { ok: true, facts: data.facts } : { ok: false, problem: data.problem });
    };
    // A phone with little memory can stop it at any point.
    reader.onerror = () => {
      reader.terminate();
      worker = null;
      done({ ok: false, problem: "It stopped, which can happen when a device is low on memory. Choose another reader." });
    };
    reader.postMessage(opened);
  });
}
