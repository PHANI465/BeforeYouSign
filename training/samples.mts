/** Writes the text of the site's sample cars, as the site itself reads it, for train.py to be tested on: npx tsx training/samples.mts */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { openFile } from "../src/files/open.ts";

const cars: Record<string, { pages: string[]; expected: unknown }> = {};
for (const car of readdirSync("samples")) {
  const pages: string[] = [];
  for (const file of readdirSync(`samples/${car}`)) {
    if (!/\.(pdf|txt)$/.test(file)) continue;
    const opened = await openFile(file, new Uint8Array(readFileSync(`samples/${car}/${file}`)));
    pages.push(...(opened.across ?? opened.pages).filter((page) => page.trim() !== ""));
  }
  cars[car] = { pages, expected: JSON.parse(readFileSync(`samples/${car}/expected.json`, "utf8")) };
}
writeFileSync("training/samples.json", `${JSON.stringify(cars, null, 1)}\n`);
