"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { type Seen, VISIT, visitQuestions } from "../../src/guide/visit.ts";
import { Plain, Word } from "../Word.tsx";

const ANSWERS: [Seen, string][] = [
  ["fine", "Looks fine"],
  ["off", "Something's off"],
  ["unsure", "Can't tell"],
];
const KEPT = "visit";
const CHECKS = VISIT.reduce((sum, { checks }) => sum + checks.length, 0);

export function Visit() {
  const [answers, setAnswers] = useState<Record<string, Seen | undefined>>({});
  const [part, setPart] = useState(0);
  const top = useRef<HTMLHeadingElement>(null);

  // Phones often reload a page after the camera or a call. The answers stay in this tab, and nowhere else.
  useEffect(() => {
    try {
      const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? "null") as { answers: typeof answers; part: number } | null;
      if (kept) {
        setAnswers(kept.answers);
        setPart(Math.min(kept.part, VISIT.length));
      }
    } catch {
      // A browser that blocks storage still works, it just forgets on reload.
    }
  }, []);
  const save = (nextAnswers: typeof answers, nextPart: number) => {
    setAnswers(nextAnswers);
    setPart(nextPart);
    try {
      sessionStorage.setItem(KEPT, JSON.stringify({ answers: nextAnswers, part: nextPart }));
    } catch {
      // As above.
    }
  };
  const go = (to: number) => {
    save(answers, to);
    top.current?.focus();
    top.current?.scrollIntoView({ block: "nearest" });
  };

  const now = VISIT[part];
  return (
    <div className="desk visit">
      <h1 className="ask">What to check when you see the car</h1>
      {part === 0 && (
        <p className="ask-help">
          {CHECKS} things that anyone can see, hear or smell. Tap an answer for each, and you'll get a list of what to ask the seller and a mechanic.
        </p>
      )}
      <ol className="steps-done" aria-label="Parts of the checklist">
        {[...VISIT.map(({ title }) => title), "Result"].map((title, i) => (
          <li key={title}>
            <button type="button" aria-current={i === part ? "step" : undefined} onClick={() => go(i)}>
              {title}
            </button>
          </li>
        ))}
      </ol>
      <h2 className="part-now" ref={top} tabIndex={-1}>
        {now ? now.title : "What to ask now"}
        {now && (
          <span>
            Part {part + 1} of {VISIT.length}
          </span>
        )}
      </h2>
      {now ? (
        <>
          {now.tip && <p className="ask-help">{now.tip}</p>}
          <div className="sheet copy-1 checks">
            {now.checks.map(({ id, look, off }) => (
              <fieldset key={id}>
                <legend>{look}</legend>
                <p>
                  Something's off if: <Plain>{off[0]!.toLowerCase() + off.slice(1)}</Plain>
                </p>
                <div className="picks">
                  {ANSWERS.map(([seen, label]) => (
                    <label key={seen}>
                      <input type="radio" name={id} checked={answers[id] === seen} onChange={() => save({ ...answers, [id]: seen }, part)} />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            {now.words && (
              <p className="tap-words">
                Tap a word to see what it means:{" "}
                {now.words.map((id) => (
                  <Word key={id} id={id} />
                ))}
              </p>
            )}
            <button type="button" className="primary" onClick={() => go(part + 1)}>
              {part === VISIT.length - 1 ? "See what to ask" : `Next: ${VISIT[part + 1]!.title.toLowerCase()}`}
            </button>
          </div>
        </>
      ) : (
        <Result answers={answers} onAgain={() => { save({}, 0); top.current?.focus(); }} />
      )}
      <p className="privacy">Your answers stay in this browser tab.</p>
    </div>
  );
}

function Result({ answers, onAgain }: { answers: Record<string, Seen | undefined>; onAgain: () => void }) {
  const { stop, seller, mechanic, again, unsure, answered, total } = visitQuestions(answers);
  const lists = [
    ["Settle this before you pay anything", stop],
    ["Ask the seller", seller],
    ["Ask a mechanic", mechanic],
    ["You couldn't tell. Check these again, or with someone else", again],
    ["You couldn't tell. Ask a mechanic to check these", unsure],
  ] as const;
  return (
    <div className="sheet copy-1 checks">
      <p className="lead">
        {answered === 0
          ? "You haven't checked anything yet. Go back to the first part and tap an answer for each one."
          : stop.length + seller.length + mechanic.length + again.length + unsure.length === 0
            ? "Nothing looked off to you. Some problems can't be seen, so still have a mechanic look before you pay."
            : "Take this list with you, and write down the answers."}
        {answered > 0 && answered < total && ` You answered ${answered} of ${total}.`}
      </p>
      {lists.map(
        ([title, items]) =>
          items.length > 0 && (
            <section key={title}>
              <h3>{title}</h3>
              <ul className="plain-list">
                {items.map((item) => (
                  <li key={item}>
                    <Plain>{item}</Plain>
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
      <div className="file-actions">
        <Link className="secondary" href="/car">
          Look up this car
        </Link>
        <button type="button" className="primary" onClick={() => print()}>
          Print or save as PDF
        </button>
        <button type="button" className="secondary" onClick={onAgain}>
          Start again
        </button>
      </div>
    </div>
  );
}
