import type { Metadata, Viewport } from "next";
import { Besley, Public_Sans } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import { ABOUT, CODE, MORE, type Page, SITE, TOOLS } from "../src/site/links.ts";
import "./globals.css";
import { Nav } from "./Nav.tsx";

const besley = Besley({ subsets: ["latin"], variable: "--font-besley" });
const publicSans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans" });

const description = "A free guide to buying a used car, for people who don't know about cars. Compare what the seller says with the records, and get the questions to ask before you pay.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "BeforeYouSign: find the problems in a used car before you pay", template: "%s | BeforeYouSign" },
  description,
  openGraph: { siteName: "BeforeYouSign", type: "website", locale: "en_US" },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: "#17453a" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${besley.variable} ${publicSans.variable}`}>
      <body>
        <a href="#content" className="skip">
          Skip to the page
        </a>
        <header className="site-header">
          <Link href="/" className="wordmark">
            BeforeYouSign
          </Link>
          <Nav />
        </header>
        <main id="content" tabIndex={-1}>
          {children}
        </main>
        <footer className="site-footer">
          <div className="footer-lists">
            <FooterList title="Before you buy" pages={[MORE[0]!, ...TOOLS]} />
            <FooterList title="About the site" pages={[...ABOUT, MORE[1]!]} />
            <div>
              <h2>Get in touch</h2>
              <ul>
                <li>
                  <Link href="/about#contact">Ask or report a problem</Link>
                </li>
                <li>
                  <a href={CODE}>See the code on GitHub</a>
                </li>
              </ul>
            </div>
          </div>
          <p>This site shows the math and what to ask. It doesn't tell you what to sign, and it isn't financial or legal advice.</p>
        </footer>
      </body>
    </html>
  );
}

const FooterList = ({ title, pages }: { title: string; pages: Page[] }) => (
  <div>
    <h2>{title}</h2>
    <ul>
      {pages.map(({ href, label }) => (
        <li key={href}>
          <Link href={href}>{label}</Link>
        </li>
      ))}
    </ul>
  </div>
);
