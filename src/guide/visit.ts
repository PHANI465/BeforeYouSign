import type { WordId } from "./words.ts";

/** Things anyone can check on a car without knowing about cars. */
export interface VisitCheck {
  id: string;
  /** What to do, starting with a verb. */
  look: string;
  /** What it looks, sounds or smells like when something is off. */
  off: string;
  /** What to ask or say when it's off, written so it can be read out loud. */
  ask: string;
  who: "seller" | "mechanic";
  /** Bad enough not to pay until it's explained. */
  stop?: true;
}

export interface VisitPart {
  title: string;
  tip?: string;
  words?: WordId[];
  checks: VisitCheck[];
}

export const VISIT: VisitPart[] = [
  {
    title: "Papers",
    words: ["vin", "title", "salvage-title", "rebuilt-title", "lien", "odometer"],
    checks: [
      { id: "vin", look: "Compare the car's number at the bottom of the windshield with the number on the papers.", off: "Any letter or number is different.", ask: "Why doesn't the VIN on the car match the papers?", who: "seller", stop: true },
      { id: "name", look: "Ask for the title. If a person is selling the car, compare the name on it with their ID.", off: "The names differ, or there's no title.", ask: "Who owns this car, and who has to sign the title?", who: "seller", stop: true },
      { id: "brand", look: "Read the title for a bank's name, or words like “salvage”, “rebuilt”, “flood” or “lien”.", off: "You see one of them.", ask: "What does this on the title mean, and can you show me the papers for it?", who: "seller" },
      { id: "miles", look: "Compare the miles on the dashboard with the papers and repair bills.", off: "An older paper shows more miles than the car does now.", ask: "Why does an older paper show more miles than the car?", who: "seller", stop: true },
    ],
  },
  {
    title: "Outside",
    tip: "Go in daylight, when it isn't raining. Water hides scratches and dents.",
    checks: [
      { id: "paint", look: "Stand back and look along each side.", off: "The color changes from one part to the next, or the gaps around the doors are uneven.", ask: "Has it been in a crash? The paint or the gaps don't match.", who: "seller" },
      { id: "rust", look: "Look low down, around the wheels and under the doors.", off: "You see holes, bubbles in the paint, or a lot of flaking rust.", ask: "How bad is the rust underneath, and is the car still safe?", who: "mechanic" },
      { id: "tires", look: "Look at all four tires.", off: "One is smooth, cracked, or more worn on one side.", ask: "Why are the tires worn like this, and what would it cost to fix the cause?", who: "mechanic" },
      { id: "ground", look: "Look at the ground where the car usually sits.", off: "There are wet spots or fresh stains.", ask: "Something is leaking. What is it, and how serious?", who: "mechanic" },
    ],
  },
  {
    title: "Inside",
    words: ["flood-damage", "check-engine"],
    checks: [
      { id: "smell", look: "Close the doors and windows, and breathe in.", off: "It smells moldy, or of a lot of air freshener.", ask: "Has water ever gotten into the car?", who: "seller" },
      { id: "carpet", look: "Lift the mats and press on the carpet, and look in the trunk.", off: "It's damp, muddy or rusty.", ask: "Is there any sign this car has been in a flood?", who: "mechanic" },
      { id: "buttons", look: "Try the windows, locks, lights, wipers, heat and air conditioning.", off: "Something doesn't work.", ask: "What would it cost to fix what doesn't work?", who: "mechanic" },
    ],
  },
  {
    title: "Starting it",
    tip: "Ask the seller not to start the car before you come. A cold engine hides less.",
    checks: [
      { id: "lights", look: "Start the car and watch the lights on the dashboard.", off: "A yellow or red light stays on, or none ever came on.", ask: "Which warnings has the car recorded, and why is a light on?", who: "mechanic" },
      { id: "sound", look: "Listen to the engine for a minute.", off: "It shakes, knocks, or sounds uneven.", ask: "Why does the engine sound rough when it's cold?", who: "mechanic" },
      { id: "smoke", look: "Look at the pipe at the back.", off: "Blue, black or thick white smoke keeps coming out.", ask: "Why does it keep smoking after it starts?", who: "mechanic" },
    ],
  },
  {
    title: "Driving it",
    tip: "Ask before you drive, and make sure you're insured. Take at least 15 minutes, on slow and fast roads.",
    words: ["transmission", "suspension"],
    checks: [
      { id: "brakes", look: "On a quiet road with nobody behind you, brake firmly.", off: "It pulls to one side, shakes, squeals or grinds.", ask: "What's wrong with the brakes, and is it safe to drive?", who: "mechanic" },
      { id: "straight", look: "On a flat, straight road, hold the wheel lightly.", off: "The car drifts to one side, or the wheel shakes.", ask: "Why doesn't it drive straight?", who: "mechanic" },
      { id: "gears", look: "Notice how it changes gears as you speed up and slow down.", off: "It jerks, waits, or bangs.", ask: "Is the transmission failing, and what would it cost?", who: "mechanic" },
      { id: "bumps", look: "Drive slowly over a bump.", off: "You hear a knock or a rattle.", ask: "What's knocking when it goes over bumps?", who: "mechanic" },
    ],
  },
];

export type Seen = "fine" | "off" | "unsure";

/** What to ask, from the answers given, starting with what to settle before paying. */
export function visitQuestions(answers: Record<string, Seen | undefined>) {
  const checks = VISIT.flatMap(({ checks }) => checks);
  const off = checks.filter(({ id }) => answers[id] === "off");
  return {
    stop: off.filter(({ stop }) => stop).map(({ ask }) => ask),
    seller: off.filter(({ who, stop }) => who === "seller" && !stop).map(({ ask }) => ask),
    mechanic: off.filter(({ who }) => who === "mechanic").map(({ ask }) => ask),
    /** What to look at once more, and what a mechanic can look at instead. */
    again: checks.filter(({ id, who }) => answers[id] === "unsure" && who === "seller").map(({ look }) => look),
    unsure: checks.filter(({ id, who }) => answers[id] === "unsure" && who === "mechanic").map(({ look }) => look),
    answered: checks.filter(({ id }) => answers[id]).length,
    total: checks.length,
  };
}
