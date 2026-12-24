import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { ComplaintData } from "../../../src/car/complaints.ts";
import { lookUpCar } from "../../../src/car/report.ts";

const input = z.object({ vin: z.string().max(40), miles: z.number().nullable() });

let complaints: Promise<ComplaintData> | undefined;
const loadComplaints = () => (complaints ??= readFile(join(process.cwd(), "data", "complaints.json"), "utf8").then((text) => JSON.parse(text) as ComplaintData));

export async function POST(request: Request) {
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, problem: "Enter the car's VIN." }, { status: 400 });
  const result = await lookUpCar(parsed.data.vin, parsed.data.miles, await loadComplaints());
  return Response.json(result, { headers: { "cache-control": "no-store" } });
}
