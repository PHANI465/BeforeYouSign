import Link from "next/link";
import { useEffect } from "react";
import { mechanicChecks, sellerQuestions } from "../../src/car/advice.ts";
import type { CarReport } from "../../src/car/report.ts";
import type { CheckedFacts } from "../../src/files/facts.ts";
import type { Verdict } from "../../src/files/judge.ts";
import { askingPrice } from "../../src/files/suggest.ts";
import { Plain } from "../Word.tsx";

export function Questions({ report, verdict, facts }: { report: CarReport | null; verdict: Verdict | null; facts: CheckedFacts | null }) {
  // On paper there is nothing to click, so everything that is folded away is opened first.
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const open = () => {
      opened = [...document.querySelectorAll<HTMLDetailsElement>(".details details:not([open])")];
      for (const item of opened) item.open = true;
    };
    const close = () => {
      for (const item of opened) item.open = false;
      opened = [];
    };
    addEventListener("beforeprint", open);
    addEventListener("afterprint", close);
    return () => {
      removeEventListener("beforeprint", open);
      removeEventListener("afterprint", close);
    };
  }, []);
  const price = facts && askingPrice(facts);
  const lists = [
    ["The seller", sellerQuestions(report, verdict, facts)],
    ["A mechanic", mechanicChecks(report, verdict)],
  ] as const;

  return (
    <>
      <div className="ask-lists">
        {lists.map(([who, questions]) => (
          <div key={who}>
            <h3>{who}</h3>
            <ul>
              {questions.map((question) => (
                <li key={question}>
                  <Plain>{question}</Plain>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="file-actions report-actions">
        <button type="button" className="primary" onClick={() => print()}>
          Print or save as PDF
        </button>
        {price !== null && (
          <Link href={`/offers#price=${price}`} className="secondary">
            Compare ways to pay ${price.toLocaleString("en-US")}
          </Link>
        )}
      </div>
    </>
  );
}
