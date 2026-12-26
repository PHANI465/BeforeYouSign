import type { Metadata } from "next";
import { Start } from "./Start.tsx";

export const metadata: Metadata = { title: "Help me start", description: "Tap an answer to two or three questions, and get the first three things to do about a used car. No car knowledge needed." };

export default function Page() {
  return <Start />;
}
