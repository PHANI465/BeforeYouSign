"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ABOUT, MORE, TOOLS } from "../src/site/links.ts";

/** A row of links where there's room. On a phone, a Menu button opens the same links with a line about each. */
export function Nav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button ref={button} type="button" className="menu-button" aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen(!open)}>
        {open ? "Close" : "Menu"}
      </button>
      <nav id="site-menu" aria-label="Main" data-open={open || undefined}>
        <ul>
          {[...TOOLS, ...ABOUT, ...MORE].map(({ href, label, note }, i) => (
            <li key={href} className={i >= TOOLS.length + ABOUT.length ? "menu-only" : undefined}>
              {/* Tapping the page you're on closes the menu too. */}
              <Link href={href} aria-current={path === href ? "page" : undefined} onClick={() => setOpen(false)}>
                {label}
                <span className="menu-note">{note}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
