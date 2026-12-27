import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { plainPartName, troubleTiming } from "../src/car/advice.ts";
import { type ComplaintData, complaintsFor } from "../src/car/complaints.ts";
import { ASKS, FIRST } from "../src/guide/start.ts";
import { VISIT } from "../src/guide/visit.ts";
import { compareOffers } from "../src/offers/compare.ts";
import { money } from "../src/offers/cost.ts";
import { EXAMPLES } from "../src/offers/examples.ts";
import { AD_AND_PAPERS } from "../src/site/example.ts";
import { FIRST_QUESTIONS } from "../src/site/questions.ts";
import { Go, Questions } from "./Blocks.tsx";
import { OldLinks } from "./OldLinks.tsx";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Page() {
  return (
    <>
      <OldLinks />
      <Hero />
      <Help />
      <Moments />
      <Why />
      <Trust />
      <section className="band" aria-labelledby="questions-title">
        <div className="band-head">
          <h2 id="questions-title">Questions people ask first</h2>
          <Link href="/questions">See all the questions</Link>
        </div>
        <Questions questions={FIRST_QUESTIONS} />
      </section>
      <section className="desk last-call" aria-labelledby="last-title">
        <h2 id="last-title" className="ask">
          Have a car in mind?
        </h2>
        <p className="ask-help">You only need its make, year and model. If you have the ad or any papers, add those too.</p>
        <p className="actions">
          <Link href="/car" className="action">
            Check a car
          </Link>
          <Link href="/start" className="action-quiet">
            Help me start
          </Link>
        </p>
      </section>
    </>
  );
}

function Hero() {
  return (
    <div className="desk hero">
      <div className="hero-words">
        <h1 className="ask">Find the problems in a used car before you pay</h1>
        <p className="ask-help">
          BeforeYouSign is a free guide for people who don't know about cars. It compares what the seller says with the records, shows you what to look at, and gives you the
          questions to ask.
        </p>
        <p className="actions">
          <Link href="/car" className="action">
            Check a car
          </Link>
          <Link href="/start" className="action-quiet">
            Help me start
          </Link>
        </p>
        <p className="hero-terms">Free, with no account. Your papers aren't saved here.</p>
      </div>
      <figure className="contrast">
        <div className="contrast-heads" aria-hidden="true">
          <span>The ad says</span>
          <span>The papers say</span>
        </div>
        <ul>
          {AD_AND_PAPERS.map(({ ad: [before, claim], paper, when, where }) => (
            <li key={claim}>
              <p>
                <span className="visually-hidden">The ad says: </span>
                <span className="said">
                  {before && `“${before}`}
                  <span className="whole">
                    {!before && "“"}
                    <span className="claim">
                      {claim}”
                      <svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
                        <path d="M1 4C18 1.5 34 5.5 52 3S84 2 99 4" />
                      </svg>
                    </span>
                  </span>
                </span>
              </p>
              <p>
                <span className="visually-hidden">The papers say: </span>
                <strong>{paper}</strong>
                <span className="contrast-from">{when ? `${where}, ${when}` : where}</span>
              </p>
            </li>
          ))}
        </ul>
        <figcaption>
          <strong className="flag flag-urgent">Serious problems found</strong>
          <span>
            This car is made up, to test the site. The answer is real. <Link href="/car#example">See everything it found</Link>
          </span>
        </figcaption>
      </figure>
    </div>
  );
}

/** The first question of the guide, asked here so one tap is enough to get going. */
const Help = () => (
  <section className="desk help" aria-labelledby="help-title">
    <div>
      <h2 id="help-title">What do you need help with?</h2>
      <p className="ask-help">Tap what fits best. After a question or two, you'll get three things to do next.</p>
    </div>
    <ul className="options">
      {ASKS[FIRST]!.options.map(({ label, note, to }) => (
        <li key={to}>
          <Link href={`/start#${to}`}>
            <span>{label}</span>
            <span className="option-note">{note}</span>
          </Link>
        </li>
      ))}
    </ul>
  </section>
);

/** Three real results, worked out from the site's own data when it's built. */
async function Moments() {
  const data = JSON.parse(await readFile(join(process.cwd(), "data", "complaints.json"), "utf8")) as ComplaintData;
  const accord = complaintsFor(data, { make: "HONDA", model: "ACCORD", series: "", trim: "", year: 2003 }, null)!;
  const { offers } = EXAMPLES[0]!;
  const { rows, verdict } = compareOffers(offers);
  const brakes = VISIT.flatMap(({ checks }) => checks).find(({ id }) => id === "brakes")!;
  const checks = VISIT.reduce((sum, part) => sum + part.checks.length, 0);
  return (
    <section className="band moments" aria-labelledby="moments-title">
      <h2 id="moments-title">Help at the three moments that matter</h2>
      <ol>
        <li>
          <div>
            <h3>Before you go to see it</h3>
            <p>
              Look the car up by name or by its VIN, the number on its windshield. You'll see its recalls, its crash ratings, and what other owners complained about. If you have the ad or any papers, the
              site compares them too.
            </p>
            <Link href="/car" className="secondary">
              Check a car
            </Link>
          </div>
          <div className="sheet copy-1">
            <p className="sheet-title">2003 Honda Accord</p>
            <p>The US road safety agency has {accord.total.toLocaleString("en-US")} complaints from owners. The parts they named most:</p>
            <ul className="bill">
              {accord.parts.slice(0, 3).map((part) => (
                <li key={part.part}>
                  <div>
                    <strong>{plainPartName(part.part)}</strong>
                    <p>{troubleTiming(part, null)}</p>
                  </div>
                  <span className="bill-points">
                    {part.count.toLocaleString("en-US")}
                    <span className="visually-hidden"> complaints</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </li>
        <li>
          <div>
            <h3>When you're next to it</h3>
            <p>Go through {checks} things that anyone can see, hear or smell. If something's off, or you can't tell, the site writes down what to ask the seller and what to ask a mechanic.</p>
            <Link href="/visit" className="secondary">
              Open the checklist
            </Link>
          </div>
          <div className="sheet copy-2">
            <p className="sheet-title">{brakes.look}</p>
            <p>Something's off if: {brakes.off[0]!.toLowerCase() + brakes.off.slice(1)}</p>
            <p className="ask-out">
              <span>If so, ask the mechanic</span>
              <q>{brakes.ask}</q>
            </p>
          </div>
        </li>
        <li>
          <div>
            <h3>Before you sign</h3>
            <p>Put in the offers you got. You'll see what each one costs in all, with every payment and fee counted, and which one costs less. The lowest rate doesn't always win.</p>
            <Link href="/offers#own" className="secondary">
              Compare payments
            </Link>
          </div>
          <div className="sheet copy-1 two-offers">
            <p className="sheet-title">A $25,000 car, paid over 5 years</p>
            <ul>
              {["0% interest", "$4,000 off, then 6.5% interest"].map((name, i) => {
                const result = rows[i]!.result;
                return (
                  <li key={name}>
                    <span>{name}</span>
                    <strong>{result.ok && money(result.cost.total)}</strong>
                    {verdict.type === "cheapest" && verdict.winner === i && <span className="tag">Costs {money(verdict.saving)} less</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        </li>
      </ol>
    </section>
  );
}

const Why = () => (
  <section className="why" aria-labelledby="why-title">
    <h2 id="why-title">The seller knows the car. You get an ad and a stack of papers.</h2>
    <div>
      <p>
        A used car is one of the biggest things many people buy, and it's easy to miss what's wrong with one. The US road safety agency estimates that{" "}
        <Go href="https://www.nhtsa.gov/vehicle-safety/odometer-fraud">more than 450,000 cars a year</Go> are sold with a false mileage reading. If the car is sold “as is”,{" "}
        <Go href="https://consumer.ftc.gov/articles/buying-used-car-dealer">the dealer won't pay for repairs</Go> after you've signed.
      </p>
      <p>The records that show these problems are often free, or already in your hands. They're just hard to read. This site reads them with you, in plain words, while you can still ask questions.</p>
      <Link href="/about">Why it was made, and who made it</Link>
    </div>
  </section>
);

const Trust = () => (
  <section className="band trust" aria-labelledby="trust-title">
    <h2 id="trust-title">You can check everything it tells you</h2>
    <dl>
      <div>
        <dt>It shows where every fact came from</dt>
        <dd>
          Each one comes with the words it was taken from: <q>12/09/2019 Texas SALVAGE title issued</q>, history report, page 2. If the words aren't in the file, it tells you.
        </dd>
      </div>
      <div>
        <dt>It says when it doesn't know</dt>
        <dd>In a test on 471 real cars, it got the recalls fully right for 453, and it never said “no recalls” when there were some. When it can't match a car, it sends you to the government's own page.</dd>
      </div>
      <div>
        <dt>Nobody pays to be here</dt>
        <dd>No ads, no dealers, no lenders, and nothing for sale. It never tells you to buy a car, or not to.</dd>
      </div>
      <div>
        <dt>It's open about its limits</dt>
        <dd>It's new, and it was made by one person with the help of AI. What was tested, and what wasn't, is written down for anyone to read.</dd>
      </div>
    </dl>
    <Link href="/how-it-works">See how it works and what was tested</Link>
  </section>
);
