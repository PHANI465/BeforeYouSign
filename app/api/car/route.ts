import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { ComplaintData, RecallNames } from "../../../src/car/complaints.ts";
import { modelChoices } from "../../../src/car/makes.ts";
import { lookUpCar, lookUpModel } from "../../../src/car/report.ts";

const miles = z.number().nullable();
const input = z.union([z.object({ vin: z.string().max(40), miles }), z.object({ make: z.string().max(40), model: z.string().max(80), year: z.number().int(), miles })]);

let complaints: Promise<ComplaintData> | undefined;
const loadComplaints = () => (complaints ??= readData());

async function readData(): Promise<ComplaintData> {
  const [owners, names] = await Promise.all([readFile(join(process.cwd(), "data", "complaints.json"), "utf8"), readFile(join(process.cwd(), "data", "recall_names.json"), "utf8")]);
  return { ...(JSON.parse(owners) as ComplaintData), recallNames: JSON.parse(names) as RecallNames };
}

/** The models to pick from, for a make and year. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const models = modelChoices(await loadComplaints(), searchParams.get("make") ?? "", Number(searchParams.get("year")));
  return Response.json({ models }, { headers: { "cache-control": "public, max-age=3600" } });
}

export async function POST(request: Request) {
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, problem: "Enter the car's VIN." }, { status: 400 });
  const asked = parsed.data;
  const data = await loadComplaints();
  const result = "vin" in asked ? await lookUpCar(asked.vin, asked.miles, data) : await lookUpModel(asked.make, asked.model, asked.year, asked.miles, data);
  return Response.json(result, { headers: { "cache-control": "no-store" } });
}
