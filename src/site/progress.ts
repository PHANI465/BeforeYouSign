/** Newest last. Each one is in the code's public history. */
export const DONE: { date: string; what: string }[] = [
  { date: "December 23, 2026", what: "Work starts, with the payment comparison and the car lookup." },
  { date: "December 24, 2026", what: "Version 1.0. The site can read a seller's papers and compare them with the ad." },
  { date: "December 25, 2026", what: "The site gets its own reader, which runs on your device, so papers don't have to be sent anywhere." },
  { date: "December 25, 2026", what: "Two readers can check the same papers. The site shows where they differ, and another AI can look at what's still open." },
];

export const NEXT: { what: string; why: string }[] = [
  { what: "Watch real first-time buyers use it", why: "It's made for them, and only they can show where it's confusing." },
  { what: "Test it on real papers", why: "With permission, and with names removed. Until then, nobody knows how often it reads them right." },
  { what: "Check it on more phones and with screen readers", why: "People stand next to a car with whatever phone they have." },
];
