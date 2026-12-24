import type { Metadata, Viewport } from "next";
import { Besley, Public_Sans } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";
import { Nav } from "./Nav.tsx";

const besley = Besley({ subsets: ["latin"], variable: "--font-besley" });
const publicSans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans" });

export const metadata: Metadata = {
  title: { default: "BeforeYouSign: buying a used car, one step at a time", template: "%s | BeforeYouSign" },
  description: "Answer a few questions by tapping, and get the first three things to do before you buy a used car. No car knowledge needed.",
};
export const viewport: Viewport = { themeColor: "#17453a" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${besley.variable} ${publicSans.variable}`}>
      <body>
        <header className="site-header">
          <Link href="/" className="wordmark">
            BeforeYouSign
          </Link>
          <Nav />
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          <p>This site shows the math and what to ask. It doesn't tell you what to sign, and it isn't financial or legal advice.</p>
          <a href="https://github.com/PHANI465/BeforeYouSign">See the code on GitHub</a>
        </footer>
      </body>
    </html>
  );
}
