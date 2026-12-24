import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { checkVin } from "../src/car/vin.ts";
import { CLAIM_SUBJECTS, FILE_KINDS, PARTS, SEVERITIES, TITLE_KINDS, WARRANTY_KINDS } from "../src/files/facts.ts";

interface Made {
  pile: string;
  kind: string;
  photo: boolean;
  text: string;
  facts: { field: string; start: number; end: number; value: { part?: string; kind?: string; severity?: string; about?: string; reading?: number } | string | number }[];
}
const made = readFileSync(new URL("../training/sample.jsonl", import.meta.url), "utf8").trim().split("\n").map((line) => JSON.parse(line) as Made);

test("made-up training documents use the same words for facts as the site", () => {
  const allowed: Record<string, readonly string[]> = { repairs: PARTS, problems: PARTS, titles: TITLE_KINDS, accidents: SEVERITIES, warranty: WARRANTY_KINDS, claims: CLAIM_SUBJECTS };
  for (const { kind, facts } of made) {
    expect(FILE_KINDS).toContain(kind);
    for (const { field, value } of facts) {
      if (!allowed[field] || typeof value !== "object") continue;
      expect(allowed[field], field).toContain(value.part ?? value.severity ?? value.about ?? value.kind);
    }
  }
});

test("every mark in them points at the words it's about", () => {
  for (const { photo, text, facts } of made.filter((page) => !page.photo)) {
    expect(photo).toBe(false);
    for (const { field, value, start, end } of facts) {
      const words = text.slice(start, end);
      expect(words).toBe(words.trim());
      if (field === "vins") {
        expect(words.toUpperCase()).toContain(value);
        expect(checkVin(String(value))).toMatchObject({ ok: true, warning: null });
      }
      if (field === "mileage" && typeof value === "object") expect(words.replaceAll(",", "")).toContain(String(value.reading));
      // Some ads write $4,800 as $4.8k.
      if (field === "price" && !words.endsWith("k")) expect(words.replaceAll(",", "")).toContain(String(value));
    }
  }
});
