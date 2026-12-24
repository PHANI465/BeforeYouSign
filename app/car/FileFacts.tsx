import type { Checked, CheckedFacts } from "../../src/files/facts.ts";
import { inMiles } from "../../src/files/suggest.ts";

type Source = Checked<{ file: number; page: number; quote: string }>;

export const countFacts = ({ files: _, ...facts }: CheckedFacts) => Object.values(facts).reduce((sum, list) => sum + list.length, 0);

const capital = (text: string) => (text ? text[0]!.toUpperCase() + text.slice(1) : text);
const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/** "2023-02-07" becomes "Feb 7, 2023", "2023-02" becomes "Feb 2023", and anything else stays as it is. */
export function shortDate(date: string): string {
  const [, year, month, day] = /^(\d{4})(?:-(\d\d))?(?:-(\d\d))?$/.exec(date) ?? [];
  if (!year) return date || "No date";
  if (!month) return year;
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day ?? 1)));
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "short", ...(day ? { day: "numeric" } : {}) });
}

export function FileFacts({ facts }: { facts: CheckedFacts }) {
  const From = ({ source }: { source: Source }) => {
    const file = facts.files[source.file - 1];
    return (
      <span className="from">
        <q>{source.quote}</q> {file?.name ?? "Unknown file"}, page {source.page}
        {source.proof === "missing" && <strong className="doubt">These words aren't in that file. Check it yourself.</strong>}
        {source.proof === "picture" && <span className="doubt">Read from a picture, so check it yourself.</span>}
      </span>
    );
  };
  const List = <T extends Source>({ title, items, say }: { title: string; items: T[]; say: (item: T) => string }) =>
    items.length > 0 && (
      <div>
        <h3>{title}</h3>
        <ul className="fact-list">
          {items.map((item, i) => (
            <li key={i}>
              {say(item)}
              <From source={item} />
            </li>
          ))}
        </ul>
      </div>
    );
  const dated = (date: string, text: string) => (date ? `${shortDate(date)}: ${text}` : capital(text));
  const mileage = [...facts.mileage].sort((a, b) => a.date.localeCompare(b.date));
  const troubled = facts.files.filter(({ kind, problem }) => problem || kind === "not about a car");

  return (
    <section className="file-facts">
      <h2>What the files say</h2>
      {troubled.length > 0 && (
        <ul className="plain-list file-problems">
          {troubled.map(({ file, name, kind, problem }) => (
            <li key={file}>
              <strong>{name}:</strong> {kind === "not about a car" ? "this isn't about a car, so nothing was taken from it." : sentence(problem)}
            </li>
          ))}
        </ul>
      )}
      {countFacts(facts) === 0 && <p className="lead">No facts about a car were found in these files.</p>}

      {mileage.length > 0 && (
        <div className="table-scroll" role="region" aria-label="Mileage over time" tabIndex={0}>
          <table className="compact mileage">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Miles</th>
                <th scope="col">Where it says so</th>
              </tr>
            </thead>
            <tbody>
              {mileage.map((item, i) => (
                <tr key={i}>
                  <th scope="row">{shortDate(item.date)}</th>
                  <td>
                    {inMiles(item).toLocaleString("en-US")}
                    {item.unit === "km" && ` (${item.reading.toLocaleString("en-US")} km)`}
                  </td>
                  <td>
                    <From source={item} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="fact-groups">
        <List title="Title" items={facts.titles} say={({ date, kind, state }) => dated(date, [`${kind} title`.replace(/^(lien|odometer problem|other) title$/, "$1"), state].filter(Boolean).join(", "))} />
        <List title="Accidents and damage" items={facts.accidents} say={({ date, what }) => dated(date, sentence(what))} />
        <List title="Still needs work" items={facts.problems} say={({ what, urgent }) => `${sentence(capital(what))}${urgent ? " Urgent." : ""}`} />
        <List title="Work already done" items={facts.repairs} say={({ date, what }) => dated(date, sentence(what))} />
        <List title="Warranty" items={facts.warranty} say={({ what }) => sentence(capital(what))} />
        <List title="What the seller says" items={facts.claims} say={({ says }) => sentence(capital(says))} />
        <List title="Asking price" items={facts.price} say={({ dollars }) => dollars.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })} />
        <List title="Owners on record" items={facts.owners} say={({ count }) => String(count)} />
        <List title="VINs" items={facts.vins} say={({ vin }) => vin} />
      </div>
    </section>
  );
}
