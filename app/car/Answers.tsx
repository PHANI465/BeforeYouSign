import type { CheckedFacts } from "../../src/files/facts.ts";
import { type Difference, READER_NAMES, type ReaderId } from "../../src/files/differ.ts";
import type { Verdict } from "../../src/files/judge.ts";
import { Quote } from "./Quote.tsx";

/** Every reader's own answer, side by side. The one that's pressed is the one explained below. */
export function Answers({ answers, shown, onShow }: { answers: { reader: ReaderId; verdict: Verdict }[]; shown: ReaderId; onShow: (reader: ReaderId) => void }) {
  return (
    <ul className="options ways" aria-label="What each reader says">
      {answers.map(({ reader, verdict: { label, score } }) => (
        <li key={reader}>
          <button type="button" aria-pressed={reader === shown} onClick={() => onShow(reader)}>
            <span>{READER_NAMES[reader]}</span>
            <span className="option-note">
              {label}
              {score !== null && `, ${score} out of 100`}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** What the file's own words say about a difference, in a sentence. */
function Ruling({ ruling, answers }: Pick<Difference, "ruling" | "answers">) {
  if (!ruling) return <p className="ruling">The file's words alone don't settle this one, so look at them yourself.</p>;
  const names = ruling.backs.map((reader) => (reader === "ours" ? "our own reader" : READER_NAMES[reader]));
  const found = answers.some(({ reader, says }) => says !== null && ruling.backs.includes(reader));
  return (
    <p className="ruling">
      <strong>
        The file backs {names.length === 0 ? "none of these answers" : new Intl.ListFormat("en-US").format(names)}
        {names.length > 0 && !found && ", which left this out"}.
      </strong>{" "}
      {ruling.why}
    </p>
  );
}

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export function Differences({ differences, unseen, files }: { differences: Difference[]; unseen: number; files: CheckedFacts["files"] }) {
  return (
    <>
      <p className="lead">
        {differences.length > 0
          ? "Any of them can be wrong, so we compared each answer with the words it points to in your file."
          : `${unseen > 0 ? "Where they could all read, they" : "They"} found the same VINs, titles, accidents, mileage, problems, warranties, owners and price.`}{" "}
        {unseen > 0 && `Our own reader can't read photos or scans, so it couldn't check ${unseen === 1 ? "1 fact" : `${unseen} facts`} found in them.`}
      </p>
      {differences.map(({ about, answers, ruling }, i) => (
        <div className="difference" key={i}>
          <h3>{about}</h3>
          <dl>
            {answers.map(({ reader, says, source }) => (
              <div key={reader}>
                <dt>{READER_NAMES[reader]}</dt>
                <dd>
                  {!(source && says && letters(source.quote) === letters(says)) && (says ?? "Didn't find this")}
                  {source && <Quote source={source} files={files} />}
                </dd>
              </div>
            ))}
          </dl>
          <Ruling ruling={ruling} answers={answers} />
        </div>
      ))}
      {differences.length > 0 && <p className="note">These checks are simple rules, not an AI. They can be wrong too, and they don't change any score. Repairs and the seller's own words aren't compared here, since readers list them in different ways.</p>}
    </>
  );
}
