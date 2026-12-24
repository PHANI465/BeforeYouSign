"use client";

import { useEffect, useRef, useState } from "react";
import { MAKES, type ModelChoice } from "../../src/car/makes.ts";

/** The makes with the most complaints on file, which are also the ones seen most often. */
const COMMON = ["Ford", "Chevrolet", "Toyota", "Honda", "Nissan", "Dodge", "Jeep", "Hyundai", "Kia", "GMC", "Volkswagen", "BMW"] as const;
const OTHERS = MAKES.filter((make) => !(COMMON as readonly string[]).includes(make));

/** What people know from a glance at the dashboard. Each stands for the middle of its range. */
const MILES: [string, number | null][] = [
  ["Under 30,000", 15_000],
  ["30,000 to 60,000", 45_000],
  ["60,000 to 100,000", 80_000],
  ["100,000 to 150,000", 125_000],
  ["Over 150,000", 175_000],
  ["I don't know", null],
];

export interface Picked {
  make: string;
  model: string;
  year: number;
  miles: number | null;
}

export function PickCar({ busy, onPick }: { busy: boolean; onPick: (car: Picked) => void }) {
  const [make, setMake] = useState<string | null>(null);
  const [allMakes, setAllMakes] = useState(false);
  const [year, setYear] = useState<number | null>(null);
  const [models, setModels] = useState<ModelChoice[] | "failed" | null>(null);
  const [model, setModel] = useState<ModelChoice | null>(null);
  const [miles, setMiles] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [newest] = useState(() => new Date().getFullYear() + 1);

  useEffect(() => {
    if (make === null || year === null) return;
    const stop = new AbortController();
    setModels(null);
    fetch(`/api/car?make=${encodeURIComponent(make)}&year=${year}`, { signal: stop.signal })
      .then((response) => response.json())
      .then((answer: { models: ModelChoice[] }) => setModels(answer.models))
      .catch(() => !stop.signal.aborted && setModels("failed"));
    return () => stop.abort();
  }, [make, year]);

  /** Runs one pick, then moves to the next question for people using a keyboard or a screen reader. */
  const pick = (change: () => void) => {
    change();
    requestAnimationFrame(() => heading.current?.focus());
  };
  const question = make === null ? "Who makes the car?" : year === null ? "What year is it?" : model === null ? "Which model is it?" : "How many miles are on it?";
  const picked: [string, string | null, () => void][] = [
    ["make", make, () => (setMake(null), setYear(null), setModel(null), setMiles(null))],
    ["year", year === null ? null : String(year), () => (setYear(null), setModel(null), setMiles(null))],
    ["model", model?.label ?? null, () => (setModel(null), setMiles(null))],
  ];

  return (
    <section className="sheet copy-1 pick-car" aria-labelledby="pick-question">
      <h2 id="pick-question" ref={heading} tabIndex={-1}>
        {question}
      </h2>
      {make !== null && (
        <p className="picked">
          {picked.map(
            ([what, value, clear]) =>
              value !== null && (
                <button key={what} type="button" disabled={busy} onClick={() => pick(clear)} aria-label={`Change the ${what}, now ${value}`}>
                  {value} <span aria-hidden="true">Change</span>
                </button>
              ),
          )}
        </p>
      )}

      {make === null && (
        <>
          <p>It's the badge on the front or back, or the first word in the ad.</p>
          <div className="tiles">
            {(allMakes ? OTHERS : COMMON).map((name) => (
              <button key={name} type="button" onClick={() => pick(() => setMake(name))}>
                {name}
              </button>
            ))}
            <button type="button" className="tile-more" onClick={() => pick(() => setAllMakes(!allMakes))}>
              {allMakes ? "Back to the common ones" : "Another make"}
            </button>
          </div>
        </>
      )}
      {make !== null && year === null && (
        <>
          <p>The ad or the car's papers say the year.</p>
          <div className="tiles small-tiles">
            {Array.from({ length: newest - 1994 }, (_, i) => newest - i).map((value) => (
              <button key={value} type="button" onClick={() => pick(() => setYear(value))}>
                {value}
              </button>
            ))}
          </div>
        </>
      )}
      {make !== null && year !== null && model === null && (
        <>
          {models === null && <p role="status">Getting the list…</p>}
          {models === "failed" && <p role="alert">The list didn't load. Check your connection, then tap the year and pick it again.</p>}
          {Array.isArray(models) && (
            <>
              <p>{models.length > 0 ? "It's the name on the back of the car, or the word after the make in the ad." : `There's nothing on file for a ${year} ${make}. Check the year, or use the car's VIN.`}</p>
              <div className="tiles">
                {models.map((choice) => (
                  <button key={choice.name} type="button" onClick={() => pick(() => setModel(choice))}>
                    {choice.label}
                  </button>
                ))}
              </div>
              {models.length > 0 && <p className="hint">Not here? Few owners have complained about it, so use the VIN to look it up.</p>}
            </>
          )}
        </>
      )}
      {make !== null && year !== null && model !== null && (
        <>
          <p>The number is on the dashboard, and most ads give it.</p>
          <div className="tiles">
            {MILES.map(([label, value]) => (
              <button
                key={label}
                type="button"
                disabled={busy}
                aria-pressed={miles === label}
                onClick={() => {
                  setMiles(label);
                  onPick({ make, model: model.name, year, miles: value });
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
