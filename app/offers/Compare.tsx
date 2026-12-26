"use client";

import { useEffect, useRef, useState } from "react";
import { compareOffers, type Row, type Verdict } from "../../src/offers/compare.ts";
import { money, type Offer, percent } from "../../src/offers/cost.ts";
import { EXAMPLES } from "../../src/offers/examples.ts";
import { type Every, KINDS, type Kind } from "../../src/offers/fields.ts";
import { type Draft, priceFrom, toDraft, toOffer } from "../../src/offers/form.ts";
import { Word } from "../Word.tsx";

const MAX_OFFERS = 4;
const EVERY: Record<Every, string> = { week: "Every week", "two-weeks": "Every 2 weeks", month: "Every month" };
const EACH: Record<number, string> = { 52: "a week", 26: "every two weeks", 12: "a month" };

export function Compare() {
  const nextId = useRef(100);
  const [example, setExample] = useState<number | null>(0);
  const [drafts, setDrafts] = useState<Draft[]>(() => EXAMPLES[0]!.offers.map(toDraft));
  const offers = drafts.map(toOffer);
  const { rows, verdict } = compareOffers(offers);

  const blank = (): Draft => ({ id: nextId.current++, name: "", kind: "loan", values: {} });
  const load = (index: number | null) => {
    setExample(index);
    setDrafts(index === null ? [blank(), blank()] : EXAMPLES[index]!.offers.map((offer) => toDraft(offer, nextId.current++)));
  };
  // The used-car page links here with "#price=9800", and the start page with "#own". The part after # stays in the browser.
  useEffect(() => {
    if (location.hash === "#own") return load(null);
    const price = priceFrom(location.hash);
    if (price === null) return;
    setExample(null);
    setDrafts([0, 1].map(() => ({ id: nextId.current++, name: "", kind: "loan", values: { price } })));
  }, []);
  const change = (id: number, update: Partial<Draft>) => setDrafts((all) => all.map((draft) => (draft.id === id ? { ...draft, ...update } : draft)));

  return (
    <>
      <div className="desk">
        <h1>Which offer costs you less?</h1>
        {example !== null && (
          <p className="made-up">
            <strong>An example.</strong> Put in the offers you got, and the answer changes as you type.{" "}
            <button type="button" onClick={() => load(null)}>
              Enter my own offers
            </button>
          </p>
        )}
        <Answer verdict={verdict} offers={offers} rows={rows} />

        <div className="examples" role="group" aria-label="Your own offers, or an example">
          <button type="button" aria-pressed={example === null} onClick={() => load(null)}>
            My own offers
          </button>
          <span>Examples:</span>
          {EXAMPLES.map(({ label }, index) => (
            <button key={label} type="button" aria-pressed={example === index} onClick={() => load(index)}>
              {label}
            </button>
          ))}
        </div>

        <div className="sheets">
          {drafts.map((draft, index) => (
            <Sheet
              key={draft.id}
              draft={draft}
              row={rows[index]!}
              position={index}
              cheapest={verdict.type === "cheapest" && verdict.winner === index}
              onChange={(update) => change(draft.id, update)}
              onRemove={drafts.length > 2 ? () => setDrafts((all) => all.filter(({ id }) => id !== draft.id)) : undefined}
            />
          ))}
          {drafts.length < MAX_OFFERS && (
            <button type="button" className="add-sheet" onClick={() => setDrafts((all) => [...all, blank()])}>
              Add another offer
            </button>
          )}
        </div>
        <p className="tap-words">
          Tap a word to see what it means:{" "}
          {(["down-payment", "apr", "term", "finance-charge", "lease", "add-on"] as const).map((id) => (
            <Word key={id} id={id} />
          ))}
        </p>
        <p className="privacy">What you type here stays in your browser.</p>
      </div>
      <Details rows={rows} />
    </>
  );
}

function Answer({ verdict, offers, rows }: { verdict: Verdict; offers: Offer[]; rows: Row[] }) {
  const name = (index: number) => offers[index]!.name;
  const only = verdict.type === "waiting" ? rows.findIndex(({ result }) => result.ok) : -1;
  const alone = rows[only]?.result;
  return (
    <div className="answer" aria-live="polite">
      {verdict.type === "waiting" && !alone && <p className="answer-main">Fill in an offer to see what it costs.</p>}
      {alone?.ok && (
        <>
          <p className="answer-main">
            {name(only)} costs {money(alone.cost.total)} in all.
          </p>
          <p>
            {alone.cost.ending !== "return" && alone.cost.extra !== null && alone.cost.extra >= 1 && `${money(alone.cost.extra)} of that is what you pay to borrow. `}
            Fill in a second offer to see which one costs less.
          </p>
        </>
      )}
      {verdict.type === "same" && <p className="answer-main">They cost the same.</p>}
      {verdict.type === "cheapest" && (
        <>
          <p className="answer-main">
            {name(verdict.winner)} costs {money(verdict.saving)} less.
          </p>
          <p>
            {rows.length > 2 && `The next cheapest is ${name(verdict.runnerUp)}. `}
            {verdict.breakEvenRate !== null && `That stays true until its yearly rate reaches about ${percent(Math.round(verdict.breakEvenRate * 10) / 10)}. `}
            {verdict.monthlyDifference !== null &&
              verdict.monthlyDifference >= 1 &&
              `You'd pay ${money(verdict.monthlyDifference)} more each month, but less overall.`}
          </p>
        </>
      )}
      {verdict.type === "not-alike" && (
        <>
          <p className="answer-main">{verdict.reason === "ending" ? "These don't end the same way." : "These are for different amounts."}</p>
          <p>
            {verdict.reason === "ending"
              ? "With some of these you own something at the end, and with others you don't, so the totals can't be compared directly."
              : "So the totals can't be compared directly."}{" "}
            {verdict.lowestRate !== null && `${name(verdict.lowestRate)} has the lowest real yearly rate, so each dollar you borrow costs least there.`}
          </p>
        </>
      )}
    </div>
  );
}

function Sheet(props: {
  draft: Draft;
  row: Row;
  position: number;
  cheapest: boolean;
  onChange: (update: Partial<Draft>) => void;
  onRemove?: () => void;
}) {
  const { draft, row, position, cheapest, onChange, onRemove } = props;
  const { result } = row;
  const id = (key: string) => `offer-${draft.id}-${key}`;
  const label = draft.name.trim() || `Offer ${position + 1}`;

  return (
    <section className={`sheet copy-${position + 1}`} aria-label={label}>
      {cheapest && <p className="flag flag-good">Costs least</p>}
      <div className="sheet-head">
        <label htmlFor={id("name")}>Offer {position + 1}</label>
        <input
          id={id("name")}
          className="sheet-name"
          value={draft.name}
          placeholder="Give it a name"
          maxLength={40}
          onChange={(event) => onChange({ name: event.target.value })}
        />
        {onRemove && (
          <button type="button" className="remove" onClick={onRemove} aria-label={`Remove ${label}`}>
            Remove
          </button>
        )}
      </div>

      <div className="boxes">
        <div className="box wide">
          <label htmlFor={id("kind")}>Type of offer</label>
          <select id={id("kind")} value={draft.kind} onChange={(event) => onChange({ kind: event.target.value as Kind })}>
            {Object.entries(KINDS).map(([kind, info]) => (
              <option key={kind} value={kind}>
                {info.label}
              </option>
            ))}
          </select>
        </div>
        {KINDS[draft.kind].fields.map((field) => (
          <div className="box" key={field.key}>
            <label htmlFor={id(field.key)}>
              {field.label}
              {field.required && <span className="required"> (needed)</span>}
            </label>
            <div className="entry">
              {field.unit === "$" && <span aria-hidden="true">$</span>}
              <input
                id={id(field.key)}
                inputMode="decimal"
                autoComplete="off"
                value={draft.values[field.key] ?? ""}
                aria-describedby={field.hint ? id(`${field.key}-hint`) : undefined}
                onChange={(event) => onChange({ values: { ...draft.values, [field.key]: event.target.value } })}
              />
              {field.unit !== "$" && <span aria-hidden={field.unit === "payments"}>{field.unit === "payments" ? "" : field.unit}</span>}
            </div>
            {field.hint && (
              <p className="hint" id={id(`${field.key}-hint`)}>
                {field.hint}
              </p>
            )}
          </div>
        ))}
        {draft.kind === "installments" && (
          <div className="box">
            <label htmlFor={id("every")}>How often</label>
            <select id={id("every")} value={draft.every ?? "month"} onChange={(event) => onChange({ every: event.target.value as Every })}>
              {Object.entries(EVERY).map(([every, text]) => (
                <option key={every} value={every}>
                  {text}
                </option>
              ))}
            </select>
          </div>
        )}
        {draft.kind === "lease" && (
          <div className="box wide check">
            <input id={id("keep")} type="checkbox" checked={draft.keep ?? false} onChange={(event) => onChange({ keep: event.target.checked })} />
            <label htmlFor={id("keep")}>I'd buy it at the end</label>
          </div>
        )}
      </div>

      <div className="sign-line">
        <span className="sign-label">Total you'd pay</span>
        <span className="sign-total">{result.ok ? money(result.cost.total) : " "}</span>
      </div>
      {!result.ok && (result.problem ? <p className="flag flag-stop">{result.problem}</p> : <p className="needs">Still needed: {result.missing.join(", ")}.</p>)}
      {result.ok &&
        result.cost.warnings.map((warning) => (
          <p key={warning} className="flag flag-stop">
            {warning}
          </p>
        ))}
      {row.rateWithLostDiscount !== null && result.ok && (
        <p className="flag flag-stop">
          Taking this means giving up {money(row.lostDiscount)} off. Counting that, it's like paying {percent(Math.round(row.rateWithLostDiscount * 10) / 10)} a year.
        </p>
      )}
    </section>
  );
}

function Details({ rows }: { rows: Row[] }) {
  const ready = rows.flatMap((row, position) => (row.result.ok ? [{ row, position, cost: row.result.cost }] : []));
  if (ready.length === 0) return null;
  return (
    <div className="details">
      <section>
        <h2>Side by side</h2>
        <div className="table-scroll" role="region" aria-label="Offers side by side" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Offer</th>
                <th scope="col">Total you'd pay</th>
                <th scope="col">Cost of borrowing</th>
                <th scope="col">Real yearly rate</th>
                <th scope="col">Payments</th>
                <th scope="col">Paid today</th>
              </tr>
            </thead>
            <tbody>
              {ready.map(({ row, position, cost }) => (
                <tr key={position}>
                  <th scope="row">
                    <span className={`chip copy-${position + 1}`} aria-hidden="true" />
                    {row.name}
                  </th>
                  <td>{money(cost.total)}</td>
                  <td>{cost.ending === "return" ? "You give it back" : cost.extra === null ? "Add the price to see" : money(Math.max(0, cost.extra < 1 ? 0 : cost.extra))}</td>
                  <td>{cost.yearlyRate === null ? (cost.ending === "return" ? "None" : "Add the price to see") : percent(cost.yearlyRate)}</td>
                  <td>
                    {cost.paymentCount === 1
                      ? `${money(cost.payment)} once`
                      : `${cost.paymentCount} of ${money(cost.payment)} ${EACH[cost.periodsPerYear] ?? ""}`}
                  </td>
                  <td>{money(cost.dueToday)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2>Ask before you sign</h2>
        <div className="ask-lists">
          {ready.map(({ row, position }) => (
            <div key={position}>
              <h3>
                <span className={`chip copy-${position + 1}`} aria-hidden="true" />
                {row.name}
              </h3>
              <ul>
                {row.result.ask.map((question) => (
                  <li key={question}>{question}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
