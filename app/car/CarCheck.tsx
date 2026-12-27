"use client";

import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { carRecalls, firstSteps, headline, plainPartName, recallPage, troubleTiming, yearComparison } from "../../src/car/advice.ts";
import type { Rating, Recall } from "../../src/car/nhtsa.ts";
import { MAKES } from "../../src/car/makes.ts";
import { titleCase } from "../../src/car/match.ts";
import { plainBody, plainDrive, plainPart } from "../../src/car/parts.ts";
import type { CarReport, Lookup } from "../../src/car/report.ts";
import { checkVin } from "../../src/car/vin.ts";
import type { CheckedFacts } from "../../src/files/facts.ts";
import { differences, type ReaderId, type Reading } from "../../src/files/differ.ts";
import { judge } from "../../src/files/judge.ts";
import { suggestLookup } from "../../src/files/suggest.ts";
import { readNumber } from "../../src/offers/form.ts";
import { Steps, useHash } from "../start/Start.tsx";
import { Plain, Word } from "../Word.tsx";
import { Answers, Differences } from "./Answers.tsx";
import type { Second } from "./askSecond.ts";
import { countFacts, FileFacts } from "./FileFacts.tsx";
import { FilesSheet } from "./FilesSheet.tsx";
import { PickCar } from "./PickCar.tsx";
import { Questions } from "./Questions.tsx";
import { Score, scoreLine } from "./Score.tsx";

const EXAMPLES = [
  { label: "2003 Honda Accord", vin: "1HGCM82633A004352", miles: "140,000" },
  { label: "2013 Ford Focus", vin: "1FADP3F29DL000001", miles: "72,000" },
  { label: "2010 Toyota Prius", vin: "JTDKN3DU8A0000001", miles: "118,000" },
];

/** The ways to check a car. The one in use is kept after the # in the address, so other pages can link to it. */
const WAYS = {
  name: { label: "By its name", note: "Make, year and model, such as a 2015 Honda Civic" },
  vin: { label: "By its VIN", note: "The car's own 17-character number. This is the most exact." },
  files: { label: "From papers or an ad", note: "Add photos, PDFs or screenshots, and an AI reads them" },
} as const;
type Way = keyof typeof WAYS;

export function CarCheck() {
  const hash = useHash();
  const way = Object.hasOwn(WAYS, hash) ? (hash as Way) : null;
  const [vin, setVin] = useState("");
  const [miles, setMiles] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [report, setReport] = useState<CarReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [shown, setShown] = useState<ReaderId>("free");
  const [files, setFiles] = useState<File[]>([]);
  const [second, setSecond] = useState<Second>(null);
  const [example, setExample] = useState<CheckedFacts | null>(null);
  const reading = readings.find(({ reader }) => reader === shown) ?? readings[0];
  const facts = reading?.facts ?? null;
  const unread = facts?.files.filter(({ problem }) => problem).map(({ name }) => name) ?? [];
  const latest = useRef(0);
  const top = useRef<HTMLHeadingElement>(null);
  const justAnswered = useRef(false);

  // The answer is above the forms, so on a phone it would arrive out of sight. This does nothing when it can be seen.
  useEffect(() => {
    if (!justAnswered.current || loading) return;
    justAnswered.current = false;
    // Folds the form away, so what to do next comes right after the answer. The back button brings it back.
    if (location.hash.length > 1) location.hash = "answer";
    top.current?.scrollIntoView({ block: "nearest" });
  }, [readings, report, loading]);

  // "/car#example" shows a made-up car whose papers were read before, so it costs nothing and sends no files.
  useEffect(() => {
    if (hash !== "example") return;
    void import("../../src/site/example.ts").then(({ EXAMPLE }) => {
      setVin(EXAMPLE.vin);
      setMiles(EXAMPLE.miles);
      void look(EXAMPLE.vin, EXAMPLE.miles);
      setExample(EXAMPLE.facts);
      setReadings([{ reader: "free", facts: EXAMPLE.facts }]);
      setShown("free");
      setFiles([]);
      setSecond(null);
      // Takes the place of "#example", so the back button doesn't open it again.
      location.replace("#answer");
    });
  }, [hash]);

  function leaveExample() {
    setReadings([]);
    setReport(null);
    setVin("");
    setMiles("");
  }

  async function look(vinText: string, milesText: string) {
    const distance = readNumber(milesText.replace(/\s*(mi|miles)$/i, ""));
    const check = checkVin(vinText);
    setReport(null);
    if (!check.ok) return setProblem(check.problem);
    if (Number.isNaN(distance)) return setProblem("Enter the mileage as a number, like 88,000.");
    await send({ vin: check.vin, miles: distance });
  }

  async function send(car: object) {
    const request = ++latest.current;
    setProblem(null);
    setReport(null);
    // The made-up car's papers have nothing to do with the next car.
    if (example) setReadings((read) => read.filter(({ facts }) => facts !== example));
    setLoading(true);
    let result: Lookup;
    try {
      const response = await fetch("/api/car", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(car),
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

  function filesRead(read: Reading[], from: File[]) {
    setReadings(read);
    setFiles(from);
    setSecond(null);
    if (read[0]) {
      setShown(read[0].reader);
      justAnswered.current = true;
    }
    // The files often carry the VIN, so the person doesn't have to type it. What they did type stays.
    const found = vin.trim() === "" ? read.map((one) => suggestLookup(one.facts)).find(Boolean) : null;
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
  const several = readings.length > 1 && !loading;
  const differ = differences(readings);
  const settled = differ.differences.filter(({ ruling }) => ruling).length;
  const answered = loading || report !== null || facts !== null;
  // Once there's an answer, what to do next matters more than the ways to look up another car.
  const choosing = !answered || way !== null || hash === "ways";

  return (
    <>
      <div className={answered ? "desk" : "desk with-aside"}>
        {answered ? <h1 ref={top}>{report ? nameOf(report) : facts ? "What the files say" : "One moment"}</h1> : <h1 className="ask">How do you want to check the car?</h1>}
        {!answered && <p className="ask-help">Any one of these is enough. It's free, and you'll get three things to do first.</p>}
        {facts && facts === example && (
          <p className="made-up">
            <strong>An example.</strong> This car, its ad and its papers were made up to test the site.{" "}
            <a href="#ways" onClick={leaveExample}>
              Check your own car
            </a>
          </p>
        )}
        <div className={answered ? "answer car-answer" : undefined} aria-live="polite">
          {answered && <p className="answer-main">{loading ? "Looking it up…" : verdict ? `${verdict.label}.` : headline(report!)}</p>}
          {verdict && facts && (
            <p>
              {scoreLine(verdict)} {report ? headline(report) : foundIn(facts)}
            </p>
          )}
          {/* The page that wasn't read could be the one that matters, so this can't wait until further down. */}
          {!loading && unread.length > 0 && (
            <p>
              <strong className="flag flag-urgent">Not everything was read.</strong> This answer leaves out some or all of {new Intl.ListFormat("en-US").format(unread)}.
              {reading!.reader === "ours" && " Our own reader can't read photos or scans, so add another reader for those."}
            </p>
          )}
          {several && (
            <p>
              {differ.differences.length === 0
                ? `The readers agree on everything ${differ.unseen > 0 ? "they could all read" : "that can change this answer"}.`
                : `The readers disagree about ${differ.differences.length === 1 ? "one thing" : `${differ.differences.length} things`}.`} Tap a reader to
              see its answer.
            </p>
          )}
          {!loading && (facts || report) && (
            <a className="see-details" href="#details">
              See what to do next
            </a>
          )}
        </div>

        {several && <Answers answers={readings.map((one) => ({ reader: one.reader, verdict: judge(one.facts, report) }))} shown={shown} onShow={setShown} />}

        {report && (
          <p className="print-only">
            {report.car.vin ? `VIN ${report.car.vin}` : "Looked up by name"}
            {report.miles !== null && `, ${report.miles.toLocaleString("en-US")} miles`}. Checked on {new Date().toLocaleDateString("en-US", { dateStyle: "long" })}.
          </p>
        )}

        {choosing ? (
          <ul className={way ? "options ways" : "options"}>
            {Object.entries(WAYS).map(([key, { label, note }]) => (
              <li key={key}>
                <a href={`#${key}`} aria-current={way === key ? "true" : undefined}>
                  <span>{label}</span>
                  {!way && <span className="option-note">{note}</span>}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          !loading && (
            <p className="start-over">
              <a href="#ways">Check another car, or add papers</a>
            </p>
          )
        )}
        {/* All three stay on the page, so switching doesn't lose what was typed or chosen. */}
        <div className="car-sheets" hidden={way !== "name"}>
          <PickCar busy={loading} onPick={(car) => void send(car)} />
          {problem && way === "name" && (
            <p className="flag flag-stop" role="alert">
              {problem}
            </p>
          )}
        </div>
        <div className="car-sheets" hidden={way !== "vin"}>
          <form className="sheet copy-1 vin-sheet" onSubmit={submit} noValidate>
            <p>
              A <Word id="vin" /> has 17 letters and numbers. Look at the bottom of the windshield on the driver's side, or on the car's title or insurance card.
            </p>
            <div className="boxes">
              <div className="box vin-box">
                <label htmlFor="vin">The car's VIN</label>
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
        </div>
        <div className="car-sheets" hidden={way !== "files"}>
          <FilesSheet onRead={filesRead} />
        </div>

        <div className="examples" role="group" aria-label="Examples" hidden={!choosing}>
          <span>Just looking? See an example:</span>
          <a href="#example">A car whose papers don't match its ad</a>
          {EXAMPLES.map((example) => (
            <button
              key={example.vin}
              type="button"
              aria-pressed={report?.car.vin === example.vin}
              onClick={() => {
                setVin(example.vin);
                setMiles(example.miles);
                setReadings([]);
                void look(example.vin, example.miles);
              }}
            >
              {example.label}
            </button>
          ))}
        </div>
        <p className="privacy" hidden={!choosing}>
          The VIN is sent to NHTSA, the US road safety agency, to look the car up. This site doesn't save it.
        </p>
        {!answered && (
          <aside className="sheet copy-2" aria-labelledby="you-get">
            <h2 id="you-get">What you'll get</h2>
            <ul className="plain-list">
              <li>Three things to do first</li>
              <li>The model's recalls, and a link to check this exact car</li>
              <li>What owners complained about, and at how many miles</li>
              <li>Questions for the seller and a mechanic, to print or save</li>
              <li>If you add papers: what doesn't match, and the words that show it</li>
            </ul>
          </aside>
        )}
      </div>
      {(report || facts) && (
        <div className="details" id="details">
          {!loading && (
            <section>
              <h2>Do these three things</h2>
              <Steps steps={firstSteps(report, verdict)} />
            </section>
          )}
          {verdict && facts && <Score verdict={verdict} files={facts.files} />}
          <div className="folds">
            {several && facts && (
              <Fold title="Where the readers differ" gist={differ.differences.length === 0 ? (differ.unseen > 0 ? "They agree on what they could all read" : "They agree") : `${differ.differences.length} ${differ.differences.length === 1 ? "thing" : "things"}, ${settled === 0 ? "to look at yourself" : `${settled} settled by the file's own words`}`} open={differ.differences.length > 0}>
                <Differences {...differ} files={facts.files} sent={files} second={second} onSecond={setSecond} />
              </Fold>
            )}
            {!loading && (
              <Fold title="Everything to ask before you buy" gist="Questions for the seller and a mechanic, to print or save">
                <Questions report={report} verdict={verdict} facts={facts} />
              </Fold>
            )}
            {facts && (
              <Fold title="What the files say" gist={foundIn(facts)} open={countFacts(facts) === 0 || facts.files.some(({ kind, problem }) => problem || kind === "not about a car")}>
                <FileFacts facts={facts} />
              </Fold>
            )}
            {report && <Report report={report} />}
          </div>
        </div>
      )}
    </>
  );
}

const foundIn = (facts: CheckedFacts) => {
  const [found, files] = [countFacts(facts), facts.files.length];
  return `${found} ${found === 1 ? "fact" : "facts"} in ${files} ${files === 1 ? "file" : "files"}.`;
};

const makeName = (make: string) => MAKES.find((name) => name.toUpperCase() === make) ?? titleCase(make);
const nameOf = ({ car }: CarReport) => `${car.year} ${makeName(car.make)} ${titleCase(car.vin ? car.model : car.trim || car.model)}`;

/** A part of the answer that stays closed until someone wants it. `gist` says what's inside in a few words. */
const Fold = ({ title, gist, open, children }: { title: string; gist: string; open?: boolean; children: ReactNode }) => (
  <details className="fold" open={open}>
    <summary>
      <h2>{title}</h2>
      <span>{gist}</span>
    </summary>
    {children}
  </details>
);

function Report({ report }: { report: CarReport }) {
  const { car, complaints, miles, recalls, rating } = report;
  const own = typeof recalls === "string" ? null : carRecalls(recalls).length;
  const rows = [
    ["Year", String(car.year)],
    ["Make and model", `${makeName(car.make)} ${titleCase(car.model)}`],
    ["Version", car.trim],
    ["Shape", plainBody(car.body)],
    ["Doors", car.doors],
    ["Engine", car.engine],
    ["Fuel", car.fuel],
    ["Wheels that drive it", plainDrive(car.drive)],
    ["Built in", car.builtIn],
  ] as const;
  return (
    <>
      <Fold title="What owners complained about" gist={complaints ? `${complaints.total.toLocaleString("en-US")} complaints about this model and year` : "Few or none on file"}>
        {complaints ? (
          <>
            <p className="lead">
              {yearComparison(report) ?? ""} Here are the parts they named most{miles !== null && `, next to the ${miles.toLocaleString("en-US")} miles on this car${car.vin ? "" : " (the middle of the range you picked)"}`}.
            </p>
            <ul className="bill">
              {complaints.parts.map((part) => (
                <li key={part.part}>
                  <div>
                    <h3>{plainPartName(part.part)}</h3>
                    <p>{troubleTiming(part, miles)}</p>
                  </div>
                  <span className="bill-points">
                    {part.count.toLocaleString("en-US")}
                    <span className="visually-hidden"> complaints</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="note">
              These are what owners told NHTSA, the US road safety agency. Nobody has checked each one, and popular cars get more of them. Miles are rounded to 25,000. Data through {longDate(complaints.through)}, listed
              under {complaints.listedAs.map(titleCase).join(" and ")}.
            </p>
          </>
        ) : (
          <p className="lead">Fewer than five complaints are on file under this model's name, or NHTSA lists it under a different name.</p>
        )}
      </Fold>

      <Fold title="Recalls" gist={own === null ? "We couldn't get these. Check the VIN yourself." : own === 0 ? "None listed for this model and year" : `${own} for this model and year`}>
        <Recalls recalls={recalls} vin={car.vin} />
      </Fold>

      <Fold title="Crash test stars" gist={rating === null ? "Not tested" : rating === "unavailable" ? "Not answering right now" : rating.overall ? `${rating.overall} of 5 overall` : "Tested in part"}>
        <Ratings rating={rating} />
      </Fold>

      {car.vin && (
        <Fold title="What the VIN says the car is" gist="Compare it with the car in front of you">
          <p className="lead">If any of this doesn't match the car in front of you, stop and find out why.</p>
          <dl className="facts">
            {rows
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
        </Fold>
      )}
    </>
  );
}

const longDate = (iso: string) => {
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
};

function Recalls({ recalls, vin }: { recalls: CarReport["recalls"]; vin: string }) {
  const exact = (
    <a href={recallPage(vin)} target="_blank" rel="noreferrer">
      {vin ? "Check this exact car on NHTSA's site" : "Check a VIN on NHTSA's site"}
    </a>
  );
  if (recalls === "unmatched") return <p className="lead">NHTSA lists this model under a name we couldn't match, so this car may have recalls. {exact} before you buy.</p>;
  if (recalls === "unavailable") return <p className="lead">NHTSA's recall list isn't answering, so this car may still have recalls. {exact} before you buy.</p>;
  const own = carRecalls(recalls);
  const addedParts = recalls.filter((recall) => recall.addedPart);
  return (
    <>
      <p className="lead">
        <Plain>A recall is a safety problem the maker has to fix.</Plain>{" "}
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
          <span className="recall-part">{plainPart(recall.part)}</span>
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
