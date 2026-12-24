import type { Metadata } from "next";
import { Words } from "./Words.tsx";

export const metadata: Metadata = { title: "Car words in plain English", description: "What car and loan words mean, such as VIN, title, lien, recall and APR, and why each one matters before you buy." };

export default function Page() {
  return <Words />;
}
