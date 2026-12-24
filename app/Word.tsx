"use client";

import { Fragment, type ReactNode, useId } from "react";
import { markWords, type WordId, WORDS, type Word as Meaning } from "../src/guide/words.ts";

/** A car word that shows its plain meaning when tapped. */
export function Word({ id, children }: { id: WordId; children?: ReactNode }) {
  const popover = useId();
  const { word, means, why }: Meaning = WORDS[id];
  return (
    <>
      <button type="button" className="word" popoverTarget={popover}>
        {children ?? word}
      </button>
      <span popover="auto" id={popover} className="meaning" role="dialog" aria-label={`What “${word}” means`}>
        <strong>{word}</strong>
        <span>{means}</span>
        {why && <span>{why}</span>}
        <button type="button" className="secondary" popoverTarget={popover} popoverTargetAction="hide">
          Close
        </button>
      </span>
    </>
  );
}

/** Text whose car words can be tapped. */
export const Plain = ({ children }: { children: string }) => (
  <>{markWords(children).map((part, i) => (typeof part === "string" ? <Fragment key={i}>{part}</Fragment> : <Word key={i} id={part.id}>{part.text}</Word>))}</>
);
