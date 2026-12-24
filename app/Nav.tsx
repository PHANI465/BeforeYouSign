"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  { href: "/", label: "Compare offers" },
  { href: "/car", label: "Check a used car" },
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
