import type { Metadata } from "next";
import Link from "next/link";
import { NOT_TESTED, TESTS } from "../../src/site/proof.ts";
import { Go, PageTop, Part } from "../Blocks.tsx";
import { Quote } from "../car/Quote.tsx";
import { EXAMPLE } from "../../src/site/example.ts";

export const metadata: Metadata = { title: "How it works", description: "Where the site's answers come from, how it reads a seller's papers, how the score is made, what was tested, and what it can't do." };

export default function Page() {
  const drop = EXAMPLE.facts.mileage.filter(({ date }) => date === "2020-09-15" || date === "2023-02-07");
  return (
    <>
      <PageTop title="How it works">Where the answers come from, what was tested, and what this site can't do for you.</PageTop>
      <div className="parts">
        <Part id="answers" title="Where the answers come from">
          <dl className="sources">
            <div>
              <dt>Recalls, crash ratings and car details</dt>
              <dd>
                Live from <Go href="https://www.nhtsa.gov/nhtsa-datasets-and-apis">NHTSA</Go>, the US government's road safety agency.
              </dd>
            </div>
            <div>
              <dt>What owners complained about</dt>
              <dd>1.4 million complaints that owners sent to NHTSA, added up by model, year, part and mileage. Nobody has checked each one, and popular cars get more of them.</dd>
            </div>
            <div>
              <dt>What a loan or lease costs</dt>
              <dd>The method in the federal lending rules, called Regulation Z. It's worked out on your own device.</dd>
            </div>
            <div>
              <dt>What the ad and papers say</dt>
              <dd>Your own files, read by an AI that you choose.</dd>
            </div>
          </dl>
        </Part>

        <Part id="papers" title="How it reads papers">
          <ol className="steps">
            <li>
              <p>
                <strong>You add what you have.</strong> The ad, a history report, repair bills, the title, an inspection, or photos of them. Then you choose who reads them, and you're told where they'll go.
              </p>
            </li>
            <li>
              <p>
                <strong>The AI copies out facts.</strong> Dates, miles, damage, title marks, promises. It doesn't judge the car. For each fact, it has to copy the words that say so.
              </p>
            </li>
            <li>
              <p>
                <strong>The site checks the words.</strong> It looks for them in your file. If they aren't there, the fact doesn't count. A photo can't be checked this way, so you're asked to look yourself.
              </p>
            </li>
            <li>
              <p>
                <strong>Fixed rules compare the facts.</strong> For example, miles that go down between two dates. The same facts always give the same answer.
              </p>
            </li>
          </ol>
          <div className="sheet copy-2 proof-slip">
            <p className="sheet-title">The mileage goes down</p>
            {drop.map((source) => (
              <Quote key={source.date} source={source} files={EXAMPLE.facts.files} />
            ))}
          </div>
          <p>
            That's from the made-up car on the home page. <Link href="/car#example">Open its full result</Link>
          </p>
        </Part>

        <Part id="score" title="What the score means">
          <p>Every car starts at 100. Each problem in the files takes off points, and each one is listed with its reason, like a bill. A salvage title takes off 40. Mileage that goes down takes off 35. A sale “as is” takes off 5.</p>
          <p>The points are this site's own judgment, not an industry standard. A high score means these files show few problems, not that the car has none. If the files don't say enough, you get no score.</p>
        </Part>

        <Part id="tested" title="What was tested">
          <dl className="sources">
            {TESTS.map(({ what, on, result }) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>
                  <span className="tested-on">Tested on: {on}.</span> {result}
                </dd>
              </div>
            ))}
          </dl>
          <h3>What hasn't been tested</h3>
          <ul className="plain-list">
            {NOT_TESTED.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p>
            The full results, including what went wrong, are with <Go href="https://github.com/PHANI465/BeforeYouSign#readme">the site's code</Go>.
          </p>
        </Part>

        <Part id="limits" title="What it can't do">
          <ul className="plain-list">
            <li>It can't see the car. Have a mechanic who doesn't work for the seller look at it before you pay.</li>
            <li>It can't know what nobody reported. A crash that was kept quiet won't be in any record.</li>
            <li>It can't tell you whether a recall was fixed on your exact car. Only NHTSA's own page can, and every result links to it.</li>
            <li>It won't tell you to buy the car, or not to.</li>
          </ul>
          <p className="actions">
            <Link href="/car" className="primary">
              Check a car
            </Link>
            <Link href="/questions" className="secondary">
              Common questions
            </Link>
          </p>
        </Part>
      </div>
    </>
  );
}
