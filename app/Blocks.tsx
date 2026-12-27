import Link from "next/link";
import type { ReactNode } from "react";
import type { Question } from "../src/site/questions.ts";

/** The top of a page that's for reading: what it is, and one line on what you'll find. */
export const PageTop = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="desk page-top">
    <h1 className="ask">{title}</h1>
    <p className="ask-help">{children}</p>
  </div>
);

/** A part of a page: its heading at the side where there's room, and above on a phone. */
export const Part = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section className="part" id={id} aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`}>{title}</h2>
    <div className="part-body">{children}</div>
  </section>
);

/** A link that opens another site in a new tab, and one of ours in the same one. */
export const Go = ({ href, className, children }: { href: string; className?: string; children: ReactNode }) =>
  href.startsWith("/") ? (
    <Link href={href} className={className}>
      {children}
    </Link>
  ) : (
    <a href={href} className={className} target="_blank" rel="noreferrer">
      {children}
      <span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  );

export const Questions = ({ questions, heading: Heading = "h3" }: { questions: Question[]; heading?: "h2" | "h3" }) => (
  <div className="folds">
    {questions.map(({ id, ask, answer, link }) => (
      <details className="fold" key={id} id={id}>
        <summary>
          <Heading>{ask}</Heading>
        </summary>
        <div className="fold-body">
          {answer.map((text) => (
            <p key={text}>{text}</p>
          ))}
          {link && (
            <p>
              <Go href={link.href}>{link.label}</Go>
            </p>
          )}
        </div>
      </details>
    ))}
  </div>
);
