/** Every page, in one place, so the menu, the footer and the site map can't disagree. */
export interface Page {
  href: string;
  label: string;
  /** What someone gets there. Shown under the label in the phone menu. */
  note: string;
}

export const SITE = "https://beforeyousign-omega.vercel.app";
export const CODE = "https://github.com/PHANI465/BeforeYouSign";
export const MAKER = { name: "Phaneendra Gavara", site: "https://phaneendragavara.dev" };

export const REPORT = {
  wrong: `${CODE}/issues/new?template=something-is-wrong.yml`,
  confusing: `${CODE}/issues/new?template=confusing-or-missing.yml`,
};

export const TOOLS: Page[] = [
  { href: "/car", label: "Check a car", note: "Recalls, complaints and what the papers say" },
  { href: "/visit", label: "Viewing checklist", note: "What to look at when you see it" },
  { href: "/offers", label: "Compare payments", note: "What a loan or lease really costs" },
  { href: "/words", label: "Car words", note: "VIN, title, lien, APR and more, explained" },
];

export const ABOUT: Page[] = [
  { href: "/how-it-works", label: "How it works", note: "Where the answers come from" },
  { href: "/about", label: "About", note: "Why this exists and who made it" },
];

/** These two are in the phone menu and the footer, but not in the row of links on a wide screen, to keep that short. */
export const START: Page = { href: "/start", label: "Help me start", note: "A few taps, then three things to do" };
export const ASKED: Page = { href: "/questions", label: "Common questions", note: "Cost, privacy and what it can't do" };

export const PAGES: Page[] = [START, ...TOOLS, ...ABOUT, ASKED];
