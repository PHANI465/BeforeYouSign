"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { carRecalls, headline, yearComparison } from "../../src/car/advice.ts";
import { PART_NAMES, type PartReport } from "../../src/car/complaints.ts";
import type { Rating, Recall } from "../../src/car/nhtsa.ts";
import { titleCase } from "../../src/car/match.ts";
import type { CarReport, Lookup } from "../../src/car/report.ts";
import { checkVin } from "../../src/car/vin.ts";
import type { CheckedFacts } from "../../src/files/facts.ts";
import { judge } from "../../src/files/judge.ts";
import { suggestLookup } from "../../src/files/suggest.ts";
import { readNumber } from "../../src/offers/form.ts";
import { countFacts, FileFacts } from "./FileFacts.tsx";
import { FilesSheet } from "./FilesSheet.tsx";
import { Questions } from "./Questions.tsx";
import { Score, scoreLine } from "./Score.tsx";

const EXAMPLES = [
  { label: "2003 Honda Accord", vin: "1HGCM82633A004352", miles: "140,000" },
  { label: "2013 Ford Focus", vin: "1FADP3F29DL000001", miles: "72,000" },
  { label: "2010 Toyota Prius", vin: "JTDKN3DU8A0000001", miles: "118,000" },
];

export function CarCheck() {
  const [vin, setVin] = useState("");
  const [miles, setMiles] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [report, setReport] = useState<CarReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [facts, setFacts] = useState<CheckedFacts | null>(null);
  const latest = useRef(0);
  const top = useRef<HTMLHeadingElement>(null);
  const justAnswered = useRef(false);

  // The answer is above the forms, so on a phone it would arrive out of sight. This does nothing when it can be seen.
  useEffect(() => {
    if (!justAnswered.current || loading) return;
    justAnswered.current = false;
    top.current?.scrollIntoView({ block: "nearest" });
  }, [facts, report, loading]);

  async function look(vinText: string, milesText: string) {
    const request = ++latest.current;
    const distance = readNumber(milesText.replace(/\s*(mi|miles)$/i, ""));
    const check = checkVin(vinText);
    setReport(null);
    if (!check.ok) return setProblem(check.problem);
    if (Number.isNaN(distance)) return setProblem("Enter the mileage as a number, like 88,000.");
    setProblem(null);
    setLoading(true);
    let result: Lookup;
    try {
      const response = await fetch("/api/car", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ vin: check.vin, miles: distance }),
      });
      result = (await response.json()) as Lookup;
    } catch {
      result = { ok: false, problem: "The lookup didn't go through. Check your connection and try again." };
    }
    if (request !== latest.current) return;
    setLoading(false);
    if (!result.ok) return setProblem(result.problem);
    justAnswered.current = true;
    setReport(result.report);
  }

  function filesRead(read: CheckedFacts | null) {
    setFacts(read);
    if (read) justAnswered.current = true;
    // The files often carry the VIN, so the person doesn't have to type it. What they did type stays.
    const found = read && vin.trim() === "" ? suggestLookup(read) : null;
    if (!found) return;
    const distance = miles.trim() !== "" ? miles : (found.miles?.toLocaleString("en-US") ?? "");
    setVin(found.vin);
    setMiles(distance);
    void look(found.vin, distance);
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void look(vin, miles);
  };

  // Facts and the car they describe are judged together, once the lookup has finished.
  const verdict = facts && !loading ? judge(facts, report) : null;

  return (
    <>
      <div className="desk">
        <h1 ref={top}>{report ? nameOf(report) : facts ? "What the files say" : "What should you ask about this car?"}</h1>
        <div className="answer" aria-live="polite">
          <p className="answer-main">{loading ? "Looking it up…" : verdict ? `${verdict.label}.` : report ? headline(report) : "Enter its VIN to find out."}</p>
          {verdict && facts && (
            <p>
              {scoreLine(verdict)} {report ? headline(report) : foundIn(facts)}
            </p>
          )}
          {!loading && (facts || report) && (
            <a className="see-details" href="#details">
              See the details
            </a>
          )}
          {!report && !loading && !facts && (
            <p>The VIN is on the title, the insurance card, and a plate you can read through the driver's side of the windshield.</p>
          )}
        </div>

        {report && (
          <p className="print-only">
            VIN {report.car.vin}
            {report.miles !== null && `, ${report.miles.toLocaleString("en-US")} miles`}. Checked on {new Date().toLocaleDateString("en-US", { dateStyle: "long" })}.
          </p>
        )}

        <div className="car-sheets">
          <form className="sheet copy-1 vin-sheet" onSubmit={submit} noValidate>
            <div className="boxes">
              <div className="box vin-box">
                <label htmlFor="vin">VIN (17 characters)</label>
                <div className="entry">
                  <input
                    id="vin"
                    value={vin}
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={24}
                    aria-invalid={problem !== null}
                    aria-describedby={problem ? "vin-problem" : undefined}
                    onChange={(event) => setVin(event.target.value.toUpperCase())}
                  />
                </div>
              </div>
              <div className="box miles-box">
                <label htmlFor="miles">Miles on it now (optional)</label>
                <div className="entry">
                  <input id="miles" inputMode="numeric" autoComplete="off" value={miles} onChange={(event) => setMiles(event.target.value)} />
                </div>
              </div>
            </div>
            <button type="submit" className="primary" disabled={loading}>
              Check this car
            </button>
            {problem && (
              <p className="flag flag-stop" id="vin-problem" role="alert">
                {problem}
              </p>
            )}
            {report?.vinWarning && <p className="flag flag-stop">{report.vinWarning}</p>}
          </form>
          <FilesSheet onRead={filesRead} />
        </div>

        <div className="examples" role="group" aria-label="Examples">
          <span>Or try one:</span>
          {EXAMPLES.map((example) => (
            <button
              key={example.vin}
              type="button"
              aria-pressed={report?.car.vin === example.vin}
              onClick={() => {
                setVin(example.vin);
                setMiles(example.miles);
                setFacts(null);
                void look(example.vin, example.miles);
              }}
            >
              {example.label}
            </button>
          ))}
        </div>
        <p className="privacy">The VIN is sent to NHTSA, the US road safety agency, to look the car up. This site doesn't save it.</p>
      </div>
      {(report || facts) && (
        <div className="details" id="details">
          {verdict && facts && <Score verdict={verdict} files={facts.files} />}
          {!loading && <Questions report={report} verdict={verdict} facts={facts} />}
          {facts && <FileFacts facts={facts} />}
          {report && <Report report={report} />}
        </div>
      )}
    </>
  );
}

const foundIn = (facts: CheckedFacts) => {
  const [found, files] = [countFacts(facts), facts.files.length];
  return `${found} ${found === 1 ? "fact" : "facts"} in ${files} ${files === 1 ? "file" : "files"}.`;
};

const nameOf = ({ car }: CarReport) => `${car.year} ${titleCase(car.make)} ${car.model}`;

function Report({ report }: { report: CarReport }) {
  const { car, complaints, miles, recalls, rating } = report;
  const comparison = yearComparison(report);
  return (
    <>
      <section>
        <h2>What owners complained about</h2>
        {complaints ? (
          <>
            <p className="lead">
              Owners have filed {complaints.total.toLocaleString("en-US")} complaints with NHTSA about the {car.year} {complaints.listedAs.map(titleCase).join(" and ")}. {comparison}
            </p>
            <div className="table-scroll" role="region" aria-label="Complaints by part" tabIndex={0}>
              <table className="compact">
                <thead>
                  <tr>
                    <th scope="col">Part</th>
                    <th scope="col">Complaints</th>
                    <th scope="col">Usual mileage</th>
                    {miles !== null && <th scope="col">After {miles.toLocaleString("en-US")} miles</th>}
                  </tr>
                </thead>
                <tbody>
                  {complaints.parts.map((part) => (
                    <tr key={part.part}>
                      <th scope="row">{PART_NAMES[part.part]}</th>
                      <td>{part.count.toLocaleString("en-US")}</td>
                      <td>{usualMiles(part)}</td>
                      {miles !== null && <td>{part.stillAhead === null ? "Not enough data" : `${Math.round((part.stillAhead / part.withMileage) * 100)}%`}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">
              These are owners' reports, not confirmed defects, and popular cars get more of them. Usual mileage covers the middle half of the complaints that gave one, rounded to 25,000 miles. Data through{" "}
              {longDate(complaints.through)}.
            </p>
          </>
        ) : (
          <p className="lead">Fewer than five complaints are on file under this model's name, or NHTSA lists it under a different name.</p>
        )}
      </section>

      <section>
        <h2>Recalls</h2>
        <Recalls recalls={recalls} vin={car.vin} />
      </section>

      <section>
        <h2>Crash ratings</h2>
        <Ratings rating={rating} />
      </section>

      <section>
        <h2>What this VIN says</h2>
        <p className="lead">If any of this doesn't match the car in front of you, stop and find out why.</p>
        <dl className="facts">
          {(
            [
              ["Year", String(car.year)],
              ["Make and model", `${titleCase(car.make)} ${car.model}`],
              ["Trim", car.trim],
              ["Body", car.body],
              ["Doors", car.doors],
              ["Engine", car.engine],
              ["Fuel", car.fuel],
              ["Drive", car.drive],
              ["Built in", car.builtIn],
            ] as const
          )
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
      </section>
    </>
  );
}

function usualMiles({ usual }: PartReport): string {
  if (!usual) return "Not enough data";
  const from = usual.from.toLocaleString("en-US");
  return usual.to === null ? `${from} and up` : `${from} to ${usual.to.toLocaleString("en-US")}`;
}

const longDate = (iso: string) => {
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
};

function Recalls({ recalls, vin }: { recalls: CarReport["recalls"]; vin: string }) {
  const exact = (
    <a href={`https://www.nhtsa.gov/recalls?vin=${vin}`} target="_blank" rel="noreferrer">
      Check this exact car on NHTSA's site
    </a>
  );
  if (recalls === "unmatched") return <p className="lead">NHTSA lists this model under a name we couldn't match, so this car may have recalls. {exact} before you buy.</p>;
  if (recalls === "unavailable") return <p className="lead">NHTSA's recall list isn't answering, so this car may still have recalls. {exact} before you buy.</p>;
  const own = carRecalls(recalls);
  const addedParts = recalls.filter((recall) => recall.addedPart);
  return (
    <>
      <p className="lead">
        {own.length === 0
          ? "NHTSA lists no recalls for this model and year. "
          : `${own.length === 1 ? "This is" : `These ${own.length} are`} for this model and year. Some may not apply to this car, and a special version can have others. `}
        {exact} to {own.length === 0 ? "be sure" : "see what it still needs"}.
      </p>
      {own.length > 0 && <RecallList recalls={own} />}
      {addedParts.length > 0 && (
        <>
          <h3>Replacement parts recalled for this car</h3>
          <p className="lead">These only matter if someone fitted one of these parts.</p>
          <RecallList recalls={addedParts} />
        </>
      )}
    </>
  );
}

const RecallList = ({ recalls }: { recalls: Recall[] }) => (
  <ul className="recalls">
    {recalls.map((recall) => (
      <RecallItem key={recall.campaign} recall={recall} />
    ))}
  </ul>
);

function RecallItem({ recall }: { recall: Recall }) {
  return (
    <li>
      <details>
        <summary>
          <span className="recall-part">{partLabel(recall.part)}</span>
          <span className="recall-date">{longDate(recall.date)}</span>
          {recall.urgent && <span className="flag flag-urgent">{recall.urgent === "park outside" ? "Fire risk: park outside" : "Don't drive until fixed"}</span>}
        </summary>
        <p>{recall.summary}</p>
        {recall.risk && <p>{recall.risk}</p>}
        {recall.fix && <p>{recall.fix}</p>}
        <p>NHTSA recall number {recall.campaign}</p>
      </details>
    </li>
  );
}

/** "ELECTRICAL SYSTEM:12V/24V/48V BATTERY" becomes "Electrical system: 12v/24v/48v battery". */
function partLabel(raw: string): string {
  const text = raw.toLowerCase().replaceAll(":", ": ").replace(/(\d)v\b/g, "$1V");
  return text ? text[0]!.toUpperCase() + text.slice(1) : "Recall";
}

function Ratings({ rating }: { rating: CarReport["rating"] }) {
  if (rating === "unavailable") return <p className="lead">NHTSA's crash ratings aren't answering right now.</p>;
  if (rating === null) return <p className="lead">NHTSA has no crash rating for this model and year.</p>;
  const stars: [string, Rating["overall"]][] = [
    ["Overall", rating.overall],
    ["Front crash", rating.front],
    ["Side crash", rating.side],
    ["Rollover", rating.rollover],
  ];
  return (
    <>
      <dl className="facts">
        {stars.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value === null ? "Not rated" : `${value} of 5 stars`}</dd>
          </div>
        ))}
      </dl>
      <p className="note">
        Tested as: {rating.testedAs}.{rating.olderTest && " NHTSA made its tests harder in 2011, so don't compare these stars with a newer car's."}
      </p>
    </>
  );
}
