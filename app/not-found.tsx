import type { Metadata } from "next";
import Link from "next/link";
import { MORE, TOOLS } from "../src/site/links.ts";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="desk start">
      <h1 className="ask">There's no page at this address</h1>
      <p className="ask-help">The link may be old, or have a typing mistake. One of these may be what you were looking for.</p>
      <ul className="options">
        {[MORE[0]!, ...TOOLS].map(({ href, label, note }) => (
          <li key={href}>
            <Link href={href}>
              <span>{label}</span>
              <span className="option-note">{note}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="start-over">
        <Link href="/">Go to the home page</Link>
      </p>
    </div>
  );
}
