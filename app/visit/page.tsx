import type { Metadata } from "next";
import { Visit } from "./Visit.tsx";

export const metadata: Metadata = { title: "Checklist for seeing a car", description: "What to look at, listen for and smell when you see a used car. No car knowledge needed." };

export default function Page() {
  return <Visit />;
}
