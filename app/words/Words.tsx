"use client";

import { useState } from "react";
import { type Word, WORDS } from "../../src/guide/words.ts";

const LIST = Object.entries(WORDS as Record<string, Word>).sort(([, a], [, b]) => a.word.localeCompare(b.word, "en"));
const key = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

export function Words() {
  const [typed, setTyped] = useState("");
  const wanted = key(typed);
  // Words with the letters in their name come first, then ones that only mention them.
  const named = LIST.filter(([, { word }]) => key(word).includes(wanted));
  const mentioned = wanted.length < 3 ? [] : LIST.filter((entry) => !named.includes(entry) && key(entry[1].means + (entry[1].why ?? "")).includes(wanted));
  const shown = [...named, ...mentioned];
  return (
    <>
      <div className="desk">
        <h1 className="ask">Which word do you want explained?</h1>
        <p className="ask-help">{LIST.length} words that sellers and lenders use, in plain English, with why each one matters to you.</p>
        <div className="sheet copy-1 find-word">
          <div className="box">
            <label htmlFor="word">Type part of it, or scroll down to see them all</label>
            <div className="entry">
              <input id="word" type="search" autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} />
            </div>
          </div>
        </div>
      </div>
      <div className="details">
        <p className="visually-hidden" role="status">
          {wanted && `${shown.length} ${shown.length === 1 ? "word" : "words"} found`}
        </p>
        {shown.length === 0 && <p className="lead">That word isn't here yet. Ask the person who used it: “What does this mean for me?” Don't sign until you understand it.</p>}
        <dl className="word-list">
          {shown.map(([id, { word, means, why }]) => (
            <div key={id} id={id}>
              <dt>{word}</dt>
              <dd>{means}</dd>
              {why && <dd>{why}</dd>}
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}
