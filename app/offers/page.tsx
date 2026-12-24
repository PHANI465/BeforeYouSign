import type { Metadata } from "next";
import { Compare } from "./Compare.tsx";

export const metadata: Metadata = { title: "Compare payments", description: "Put in a loan, lease or payment plan to see what it really costs, and which offer costs you less." };

export default function Page() {
  return <Compare />;
}
