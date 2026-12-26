"use client";

import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { ANSWERS, ASKS, FIRST, type Todo } from "../../src/guide/start.ts";
import { Plain } from "../Word.tsx";

const onHash = (changed: () => void) => {
  addEventListener("hashchange", changed);
  return () => removeEventListener("hashchange", changed);
};
/** The part after # says which question is showing, so the phone's back button goes back one question. */
export const useHash = () => useSyncExternalStore(onHash, () => decodeURIComponent(location.hash.slice(1)), () => "");

export function Start() {
  const hash = useHash();
  const at = Object.hasOwn(ASKS, hash) || Object.hasOwn(ANSWERS, hash) ? hash : FIRST;
  const top = useRef<HTMLHeadingElement>(null);
  const shown = useRef(at);
  useEffect(() => {
    if (shown.current === at) return;
    shown.current = at;
    top.current?.focus({ preventScroll: true });
    scrollTo({ top: 0 });
  }, [at]);

  const question = ASKS[at];
  const answer = ANSWERS[at];
  return (
    <div className="desk start">
      <h1 className="ask" ref={top} tabIndex={-1}>
        {question?.ask ?? answer!.title}
      </h1>
      {question && (
        <>
          {question.help && <p className="ask-help">{question.help}</p>}
          <ul className="options">
            {question.options.map(({ label, note, to }) => (
              <li key={label}>
                <a href={`#${to}`}>
                  <span>{label}</span>
                  {note && <span className="option-note">{note}</span>}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {answer && (
        <div className="sheet copy-1 first-steps">
          <h2>Do these three things</h2>
          <Steps steps={answer.todo} />
        </div>
      )}
      {at === FIRST ? (
        <p className="start-over">
          <Link href="/car">Skip this and check a car</Link>
          <Link href="/words">What does a car word mean?</Link>
        </p>
      ) : (
        <p className="start-over">
          <button type="button" onClick={() => history.back()}>
            Back
          </button>
          <a href={`#${FIRST}`}>Start over</a>
        </p>
      )}
    </div>
  );
}

/** Numbered because they're meant to be done in this order. */
export function Steps({ steps }: { steps: Todo[] }) {
  return (
    <ol className="steps">
      {steps.map(({ text, link }) => (
        <li key={text}>
          <p>
            <Plain>{text}</Plain>
          </p>
          {link &&
            (link.href.startsWith("/") ? (
              <Link href={link.href} className="secondary">
                {link.label}
              </Link>
            ) : (
              <a href={link.href} className="secondary" target="_blank" rel="noreferrer">
                {link.label}
              </a>
            ))}
        </li>
      ))}
    </ol>
  );
}
