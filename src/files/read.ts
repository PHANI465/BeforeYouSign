import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { base64, heading, INSTRUCTIONS, MAX_OUTPUT, request } from "./ask.ts";
import { checkFacts } from "./check.ts";
import { AskedFacts, type CheckedFacts, ReadFacts } from "./facts.ts";
import { FileProblem, type OpenedFile } from "./open.ts";

export const MODEL = "claude-opus-5-6";
/** Longer than any set of files a person would bring for one car. It also bounds what one read can cost. */
const MAX_INPUT = 100_000;

function contentOf(files: OpenedFile[]): Anthropic.ContentBlockParam[] {
  return [
    ...files.flatMap((file, i): Anthropic.ContentBlockParam[] => [
      { type: "text", text: heading(file, i) },
      file.type === "text/plain"
        ? { type: "document", source: { type: "text", media_type: "text/plain", data: file.pages[0]! } }
        : file.type === "application/pdf"
          ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64(file.data) } }
          : { type: "image", source: { type: "base64", media_type: file.type, data: base64(file.data) } },
    ]),
    { type: "text", text: request(files) },
  ];
}

/** Reads files with Claude, paid for with the person's own key. */
export async function readFiles(client: Anthropic, files: OpenedFile[]): Promise<CheckedFacts> {
  const asked = {
    model: MODEL,
    system: INSTRUCTIONS,
    messages: [{ role: "user" as const, content: contentOf(files) }],
    output_config: { effort: "medium" as const, format: { type: "json_schema" as const, schema: zodOutputFormat(AskedFacts).schema } },
  };
  const { input_tokens } = await client.messages.countTokens(asked);
  if (input_tokens > MAX_INPUT) throw new FileProblem("There's too much in those files to read at once. Send fewer pages.");
  const answer = await client.messages.stream({ ...asked, max_tokens: MAX_OUTPUT }).finalMessage();
  if (answer.stop_reason === "max_tokens") throw new FileProblem("There's too much in those files to list at once. Send fewer files.");
  if (answer.stop_reason === "refusal") throw new FileProblem("Claude wouldn't read those files. Try leaving one out.");
  if (answer.stop_reason !== "end_turn") throw new Error(`Claude stopped early: ${answer.stop_reason}`);
  const text = answer.content.findLast((block) => block.type === "text")?.text ?? "";
  return checkFacts(ReadFacts.parse(JSON.parse(text)), files);
}

/** What to tell the person when reading with their own key fails. */
export function explain(error: unknown): string {
  if (error instanceof FileProblem) return error.message;
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return "Claude didn't accept that key. Check that you copied all of it.";
  if (error instanceof Anthropic.APIConnectionError) return "Claude couldn't be reached. Check your connection and try again.";
  if (error instanceof Anthropic.APIError) {
    // Reaching a spending limit or running out of credit can also come back as a plain "bad request" or "too many requests".
    if (error.type === "billing_error" || error.status === 402 || /usage limits|credit balance/i.test(error.message)) return "That key's account has no credit left, or has reached its spending limit.";
    if (/not scoped to a workspace/i.test(error.message)) return "That key covers a whole organization. Use one made for a single workspace.";
    if (error.status === 429 || (error.status ?? 0) >= 500) return "Claude is busy right now. Wait a minute and try again.";
  }
  return "Something went wrong while reading those files. Try again, or send fewer of them.";
}
