"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import type { FreeReading } from "../../src/files/budget.ts";
import { READER_NAMES, type ReaderId, type Reading } from "../../src/files/differ.ts";
import { MAX_BYTES, MAX_FILES } from "../../src/files/open.ts";
import type { FilesAnswer } from "../api/files/route.ts";

/** Phone photos are far bigger than an AI needs to read them, and too big to send. */
const LONGEST_SIDE = 1568;

async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return file;
  const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
  if (scale === 1 && file.size < 1_000_000 && /jpeg|png|webp/.test(file.type)) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const pen = canvas.getContext("2d")!;
  // A JPG can't be see-through, and without this a see-through screenshot would turn black.
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const smaller = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  return smaller ? new File([smaller], file.name, { type: "image/jpeg" }) : file;
}

async function readFree(files: File[]): Promise<FilesAnswer> {
  const form = new FormData();
  for (const file of files) form.append("file", file);
  try {
    const response = await fetch("/api/files", { method: "POST", body: form });
    if (response.status === 413) return { ok: false, problem: "Those files are too big together. Send 4 MB at most." };
    return (await response.json()) as FilesAnswer;
  } catch {
    return { ok: false, problem: "The files didn't go through. Check your connection and try again." };
  }
}

/** Reads the files from this browser, so the key never reaches this site's server. */
async function readWithOwnKey(files: File[], apiKey: string): Promise<FilesAnswer> {
  const [{ default: Anthropic }, { openFiles }, { explain, readFiles }] = await Promise.all([import("@anthropic-ai/sdk"), import("../../src/files/open.ts"), import("../../src/files/read.ts")]);
  try {
    const opened = await openFiles(await Promise.all(files.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) }))));
    return { ok: true, facts: await readFiles(new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 0 }), opened) };
  } catch (error) {
    return { ok: false, problem: explain(error) };
  }
}

/** Who can read the files, with what it means for the person. `where` says where their files go. */
const READERS: { id: ReaderId; note: string; where: string }[] = [
  {
    id: "free",
    note: "Free, up to a daily limit. Reads photos and scans too.",
    where: "Files are sent through Vercel, which runs this site, to GPT-5.2, an AI made by OpenAI. This site and Vercel don't save them. OpenAI normally deletes them within 30 days.",
  },
  {
    id: "ours",
    note: "Free, with no limit. Works on your own device, but can't read photos or scans, and can miss more. Downloads about 40 MB the first time.",
    where: "Our own reader works on this device, so your files don't leave it.",
  },
  {
    id: "own",
    note: "Needs your own API key, and Anthropic charges you for it. Reads photos and scans too.",
    where: "Files are sent to Claude, an AI made by Anthropic. This site doesn't save them. Anthropic normally deletes them within 30 days.",
  },
];

export function FilesSheet({ onRead }: { onRead: (readings: Reading[], files: File[]) => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [free, setFree] = useState<FreeReading | null>(null);
  const [chosen, setChosen] = useState<ReaderId[] | null>(null);
  const [key, setKey] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const [step, setStep] = useState("");
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/files")
      .then((response) => response.json())
      .then((answer: { free: FreeReading }) => setFree(answer.free))
      .catch(() => setFree("off"));
  }, []);
  const freeGone = free === "off" || free === "used up";
  const picked = (chosen ?? [freeGone ? "ours" : "free"]).filter((id) => id !== "free" || !freeGone);

  function add(chosen: Iterable<File>) {
    const all = [...files, ...chosen].filter((file, i, list) => list.findIndex((other) => other.name === file.name && other.size === file.size) === i);
    setProblems(all.length > MAX_FILES ? [`Only the first ${MAX_FILES} files were kept.`] : []);
    setFiles(all.slice(0, MAX_FILES));
  }

  async function read(event: FormEvent) {
    event.preventDefault();
    if (files.length === 0) return setProblems(["Choose at least one file."]);
    if (picked.length === 0) return setProblems(["Choose who should read them."]);
    if (picked.includes("own") && key.trim() === "") return setProblems(["Enter your Claude key first."]);
    setProblems([]);
    setStep("");
    setReading(true);
    onRead([], []);
    const ready = await Promise.all(files.map(shrink));
    if (ready.reduce((sum, { size }) => sum + size, 0) > MAX_BYTES) {
      setReading(false);
      return setProblems(["Those files are too big together. Send 4 MB at most."]);
    }
    const read: Record<ReaderId, () => Promise<FilesAnswer>> = {
      free: () => readFree(ready),
      own: () => readWithOwnKey(ready, key.trim()),
      ours: async () => (await import("./onDevice.ts")).readOnDevice(ready, setStep),
    };
    // The ones that read photos come first, since theirs is the fuller answer.
    const answers = await Promise.all((["free", "own", "ours"] as const).filter((id) => picked.includes(id)).map(async (reader) => ({ reader, answer: await read[reader]() })));
    setReading(false);
    setProblems(answers.flatMap(({ reader, answer }) => (answer.ok ? [] : [answers.length > 1 ? `${READER_NAMES[reader]}: ${answer.problem}` : answer.problem])));
    onRead(answers.flatMap(({ reader, answer }) => (answer.ok ? [{ reader, facts: answer.facts }] : [])), ready);
  }

  return (
    <form
      className="sheet copy-2 files-sheet"
      onSubmit={read}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        if (!reading) add(event.dataTransfer.files);
      }}
    >
      <h2>Add what you have</h2>
      <p>A history report, an inspection, repair bills, the title, or the ad. Photos, screenshots, PDFs and text files all work. One is enough to start.</p>

      {files.length > 0 && (
        <ul className="file-list">
          {files.map((file) => (
            <li key={`${file.name}-${file.size}`}>
              <span>{file.name}</span>
              <button type="button" className="remove" disabled={reading} onClick={() => setFiles(files.filter((other) => other !== file))} aria-label={`Remove ${file.name}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        aria-label="Files about the car"
        accept="application/pdf,image/*,text/plain,.pdf,.txt"
        onChange={(event) => {
          add(event.target.files ?? []);
          event.target.value = "";
        }}
      />
      {files.length > 0 && (
        <fieldset className="readers" disabled={reading}>
          <legend>Who should read them?</legend>
          <p>Choose more than one to compare their answers.</p>
          {READERS.map(({ id, note }) => {
            const gone = id === "free" && freeGone;
            return (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={picked.includes(id)}
                  disabled={gone}
                  onChange={(event) => setChosen(event.target.checked ? [...picked, id] : picked.filter((other) => other !== id))}
                />
                <span>
                  <strong>{READER_NAMES[id]}</strong>
                  <span className="hint">{gone ? (free === "used up" ? "Used up for today. It's back tomorrow." : "Not available right now.") : note}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
      {files.length > 0 && picked.includes("own") && (
        <div className="boxes key-boxes">
          <div className="box wide">
            <label htmlFor="claude-key">Your Claude API key</label>
            <div className="entry">
              <input id="claude-key" type="password" autoComplete="off" spellCheck={false} value={key} aria-describedby="claude-key-hint" onChange={(event) => setKey(event.target.value)} />
            </div>
            <p className="hint" id="claude-key-hint">
              It goes from this browser straight to Anthropic, never to this site, and is forgotten when you leave. One read can cost up to $0.65.
            </p>
          </div>
        </div>
      )}

      <div className="file-actions">
        <button type="button" className={files.length > 0 ? "secondary" : "primary"} disabled={reading} onClick={() => picker.current?.click()}>
          {files.length > 0 ? "Add more files" : "Choose files"}
        </button>
        {files.length > 0 && (
          <button type="submit" className="primary" disabled={reading}>
            {reading ? "Reading…" : "Read these files"}
          </button>
        )}
      </div>

      {problems.map((problem) => (
        <p className="flag flag-stop" role="alert" key={problem}>
          {problem}
        </p>
      ))}
      <p className="hint files-hint" aria-live="polite">
        {reading
          ? `${picked.every((id) => id === "ours") ? "" : "This can take a couple of minutes. "}Keep this page open.`
          : READERS.filter(({ id }) => picked.includes(id)).map(({ where }) => where).join(" ")}
      </p>
      {reading && step && (
        <p className="hint">
          {READER_NAMES.ours}: {step}.
        </p>
      )}
    </form>
  );
}
