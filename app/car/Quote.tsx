import type { CheckedFacts } from "../../src/files/facts.ts";
import type { Source } from "../../src/files/judge.ts";

/** The words a fact came from, and where they are. */
export function Quote({ source, files }: { source: Source; files: CheckedFacts["files"] }) {
  return (
    <span className="from">
      <q>{source.quote}</q> {files[source.file - 1]?.name ?? "Unknown file"}, page {source.page}
      {source.proof === "missing" && <strong className="doubt">These words aren't in that file. Check it yourself.</strong>}
      {source.proof === "picture" && <span className="doubt">Read from a picture, so check it yourself.</span>}
    </span>
  );
}
