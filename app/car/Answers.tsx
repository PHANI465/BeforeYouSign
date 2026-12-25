import type { CheckedFacts } from "../../src/files/facts.ts";
import { type Difference, READER_NAMES, type ReaderId } from "../../src/files/differ.ts";
import type { Verdict } from "../../src/files/judge.ts";
import { openQuestions, type OpenQuestion, type SecondAnswer } from "../../src/files/questions.ts";
import { askSecond, type Second } from "./askSecond.ts";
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

/** Who the file, or a second AI, says is right about a difference. */
function Ruling({ ruling, answers, second }: Pick<Difference, "ruling" | "answers"> & { second: { question: OpenQuestion; answer: SecondAnswer } | undefined }) {
  if (!ruling && !second) return <p className="ruling">The file's words alone don't settle this one, so look at them yourself.</p>;
  if (!ruling && second!.answer.option === null) return <p className="ruling">Mistral couldn't settle this one either, so look at the words yourself.</p>;
  const backs = ruling?.backs ?? second!.question.readers[second!.answer.option!] ?? [];
  const names = backs.map((reader) => (reader === "ours" ? "our own reader" : READER_NAMES[reader]));
  const found = answers.some(({ reader, says }) => says !== null && backs.includes(reader));
  return (
    <p className="ruling">
      <strong>
        {ruling ? "The file" : "Mistral"} backs {names.length === 0 ? "none of these answers" : new Intl.ListFormat("en-US").format(names)}
        {names.length > 0 && !found && ", which left this out"}.
      </strong>{" "}
      {ruling ? ruling.why : `It points to “${second!.answer.quote.replace(/[.\s]+$/, "")}”.${second!.answer.proof === "picture" ? " That's in a photo, so check it yourself." : ""}`}
    </p>
  );
}

/** Asks another AI about what the simple rules couldn't settle. It only happens when the person presses the button, because pages leave their device. */
function AskSecond({ questions, files, second, onSecond }: { questions: OpenQuestion[]; files: File[]; second: Second; onSecond: (second: Second) => void }) {
  if (questions.length === 0 || (second && "answers" in second)) return null;
  const asking = second !== null && "asking" in second;
  return (
    <div className="second">
      <p>
        {questions.length === 1 ? "One is" : `${questions.length} are`} still open. Another AI, Mistral, can look at {questions.length === 1 ? "it" : "them"} for free.
      </p>
      <button
        type="button"
        className="secondary"
        disabled={asking}
        onClick={async () => {
          onSecond({ asking: true });
          onSecond(await askSecond(files, questions));
        }}
      >
        {asking ? "Asking Mistral…" : "Ask Mistral"}
      </button>
      {second && "problem" in second && (
        <p className="flag flag-stop" role="alert">
          {second.problem}
        </p>
      )}
      <p className="hint">Only the pages in question are sent, through Vercel, which runs this site, to Mistral, an AI company in France. This site and Vercel don't save them. Mistral normally deletes them within 30 days.</p>
    </div>
  );
}

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export function Differences({
  differences,
  unseen,
  files,
  sent,
  second,
  onSecond,
}: {
  differences: Difference[];
  unseen: number;
  files: CheckedFacts["files"];
  /** The files themselves, to send a page from. */
  sent: File[];
  second: Second;
  onSecond: (second: Second) => void;
}) {
  const questions = openQuestions(differences);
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
          <Ruling ruling={ruling} answers={answers} second={second && "answers" in second ? second.answers.find(({ question }) => question.at === i) : undefined} />
        </div>
      ))}
      <AskSecond questions={questions} files={sent} second={second} onSecond={onSecond} />
      {differences.length > 0 && <p className="note">{second && "answers" in second ? "Mistral can be wrong too, and so can our simple checks. Neither changes any score." : "These checks are simple rules, not an AI. They can be wrong too, and they don't change any score."} Repairs and the seller's own words aren't compared here, since readers list them in different ways.</p>}
    </>
  );
}
