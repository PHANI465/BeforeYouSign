import type { CheckedFacts } from "../../src/files/facts.ts";
import type { Verdict } from "../../src/files/judge.ts";
import { Quote } from "./Quote.tsx";

/** One sentence under the label. */
export function scoreLine({ score, missing }: Verdict): string {
  if (score !== null) return `These files score ${score} out of 100. Every point taken off is explained below.`;
  return missing.length > 0 ? "There isn't enough in these files for a score." : "Files for another car can't be scored.";
}

/** The score as an itemised bill: 100 at the top, what each problem costs, and the total to finish. */
export function Score({ verdict, files }: { verdict: Verdict; files: CheckedFacts["files"] }) {
  const { score, findings, missing, notes } = verdict;
  if (findings.length === 0 && missing.length === 0 && notes.length === 0 && score === null) return null;
  return (
    <section className="score">
      <h2>{score === null ? "What stands out" : "How it scored"}</h2>
      <ul className="bill">
        {score !== null && (
          <li>
            <p>Every car starts at</p>
            <span className="bill-points">100</span>
          </li>
        )}
        {findings.map((finding) => (
          <li key={finding.title}>
            <div>
              <h3>
                {finding.title} {finding.level === "serious" && <span className="flag flag-urgent">Serious</span>}
              </h3>
              <p>{finding.why}</p>
              {finding.sources.length > 0 && (
                <details>
                  <summary>Where it says so</summary>
                  {finding.sources.map((source, i) => (
                    <Quote key={i} source={source} files={files} />
                  ))}
                </details>
              )}
            </div>
            {score !== null && (
              <span className="bill-points">
                {finding.points === 0 ? "0" : `−${finding.points}`}
                <span className="visually-hidden"> points</span>
              </span>
            )}
          </li>
        ))}
      </ul>
      {score !== null && (
        <div className="sign-line">
          <span>{findings.reduce((sum, { points }) => sum + points, 0) > 100 ? "Score, which can't go below 0" : "Score out of 100"}</span>
          <span className="sign-total">{score}</span>
        </div>
      )}
      {missing.length > 0 && (
        <>
          <h3>To get a score, add</h3>
          <ul className="plain-list">
            {missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </>
      )}
      <p className="note">
        {notes.map((text) => `${text} `)}
        {score !== null && "The points are this site's own judgment, not an industry standard. A high score means these files show few problems, not that the car has none."}
      </p>
    </section>
  );
}
