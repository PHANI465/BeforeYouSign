// Puts the site's own reader in public/, where a browser can download it. It's too big to keep in the code, so it comes from this project's releases.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const VERSION = "1";
const FROM = `https://github.com/PHANI465/BeforeYouSign/releases/download/reader-${VERSION}`;
/** What each file must be, so nothing else can take its place. */
const FILES = JSON.parse(readFileSync(new URL("./reader.json", import.meta.url), "utf8"));

const folder = new URL(`../public/reader/${VERSION}/`, import.meta.url);
const right = (data, { sha256, bytes }) => data.length === bytes && createHash("sha256").update(data).digest("hex") === sha256;
mkdirSync(folder, { recursive: true });
await Promise.all(
  Object.entries(FILES).map(async ([name, wanted]) => {
    const place = new URL(name, folder);
    try {
      if (right(readFileSync(place), wanted)) return;
    } catch {
      // It isn't here yet.
    }
    const response = await fetch(`${FROM}/${name}`);
    if (!response.ok) throw new Error(`Couldn't download ${name}: ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    if (!right(data, wanted)) throw new Error(`${name} isn't the file it should be.`);
    writeFileSync(place, data);
  }),
);
