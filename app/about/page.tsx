import type { Metadata } from "next";
import Link from "next/link";
import { CODE, MAKER, REPORT } from "../../src/site/links.ts";
import { DONE, NEXT } from "../../src/site/progress.ts";
import { Go, PageTop, Part } from "../Blocks.tsx";

export const metadata: Metadata = { title: "About", description: "Why BeforeYouSign exists, what it's trying to do, who made it, what works today and what comes next." };

export default function Page() {
  return (
    <>
      <PageTop title="Nobody should have to sign for a car they don't understand">That's why this site exists. Here's what it's for, who made it, and how far along it is.</PageTop>
      <div className="parts">
        <Part id="why" title="Why it was made">
          <p>
            When you buy a used car, the seller has had time to learn everything about it. You have an ad, some papers full of words you may never have seen, and someone waiting for an answer. People who know
            cars know what to look for. Everyone else has to hope.
          </p>
          <p>A lot of what you'd want to know is already written down: in government records, in the papers, sometimes in the ad itself. It's scattered, and it's hard to read. That's a problem a website can help with.</p>
          <blockquote>
            <p>My first project helped only retailers, so I wanted something many people could really use.</p>
            <footer>{MAKER.name}, who made this site</footer>
          </blockquote>
        </Part>

        <Part id="mission" title="The mission">
          <p className="big">Help anyone buying a used car see its problems, and know what to ask, while they can still say no.</p>
          <ul className="plain-list">
            <li>
              <strong>Plain words.</strong> If someone who knows nothing about cars can't use it, it isn't done.
            </li>
            <li>
              <strong>Facts you can check.</strong> Every answer shows where it came from.
            </li>
            <li>
              <strong>On the buyer's side.</strong> No ads, and no money from dealers or lenders.
            </li>
            <li>
              <strong>Honest about what it doesn't know.</strong> A gap you know about is safer than a guess.
            </li>
          </ul>
          <p>In the long run, the hope is simple: whoever you are, and however little you know about cars, you can walk in knowing what the seller knows.</p>
        </Part>

        <Part id="who" title="Who's behind it">
          <p>
            {MAKER.name} made it, with the help of AI. It's a personal project, not a company. You can see <Go href={MAKER.site}>more of their work</Go>, and{" "}
            <Go href={CODE}>all of the site's code</Go> is open for anyone to read.
          </p>
        </Part>

        <Part id="progress" title="How far along it is">
          <p>The site is new. Everything in the menu works today. There are no results from real buyers yet, so you won't find any reviews or success stories here.</p>
          <h3>Done so far</h3>
          <ol className="log">
            {DONE.map(({ date, what }) => (
              <li key={what}>
                <span>{date}</span>
                <p>{what}</p>
              </li>
            ))}
          </ol>
          <h3>Next, and not done yet</h3>
          <ul className="log">
            {NEXT.map(({ what, why }) => (
              <li key={what}>
                <strong>{what}</strong>
                <p>{why}</p>
              </li>
            ))}
          </ul>
        </Part>

        <Part id="contact" title="Get in touch">
          <p>The most useful thing you can do is try the site on a car, and say where it was wrong or lost you.</p>
          <ul className="contact">
            <li>
              <Go href={REPORT.wrong} className="secondary">
                Report a mistake
              </Go>
              <p>A wrong fact, a broken page, or a recall it missed.</p>
            </li>
            <li>
              <Go href={REPORT.confusing} className="secondary">
                Say what's confusing or missing
              </Go>
              <p>A word you didn't understand, or help you wanted and didn't find.</p>
            </li>
            <li>
              <Go href={MAKER.site} className="secondary">
                Write to {MAKER.name.split(" ")[0]}
              </Go>
              <p>For anything you don't want in public. Their own site lists ways to reach them.</p>
            </li>
          </ul>
          <p className="note">The first two are on GitHub. You need a free account there, and anyone can read what you write, so leave out names, VINs and anything from the papers.</p>
          <p>
            Not ready to write? <Link href="/questions">The common questions</Link> may already have your answer.
          </p>
        </Part>
      </div>
    </>
  );
}
