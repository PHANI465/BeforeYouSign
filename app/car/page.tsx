import type { Metadata } from "next";
import { CarCheck } from "./CarCheck.tsx";

export const metadata: Metadata = {
  title: "Check a used car",
  description: "Enter a VIN to see a used car's recalls, crash ratings, and what other owners complained about, and at what mileage.",
};

export default function Page() {
  return <CarCheck />;
}
