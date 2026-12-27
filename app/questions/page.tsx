import type { Metadata } from "next";
import Link from "next/link";
import { QUESTIONS } from "../../src/site/questions.ts";
import { PageTop, Questions } from "../Blocks.tsx";

export const metadata: Metadata = { title: "Common questions", description: "What BeforeYouSign costs, what happens to your papers, how far to trust the AI, and what the site can't do." };

export default function Page() {
  return (
    <>
      <PageTop title="Common questions">What it costs, what happens to your papers, and how far to trust it.</PageTop>
      <div className="band reading">
        <Questions questions={QUESTIONS} heading="h2" />
        <p>
          Something else? <Link href="/about#contact">Get in touch</Link>, or <Link href="/how-it-works">read how it works</Link>.
        </p>
      </div>
    </>
  );
}
