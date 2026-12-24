"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  { href: "/car", label: "Check a car" },
  { href: "/visit", label: "Checklist" },
  { href: "/offers", label: "Payments" },
  { href: "/words", label: "Car words" },
] as const;

export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="Tools">
      {PAGES.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
