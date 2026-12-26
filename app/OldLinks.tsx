"use client";

import { useEffect } from "react";

/** The questions used to be on the home page, at addresses such as "/#found". They're at "/start#found" now. */
export function OldLinks() {
  useEffect(() => {
    const id = location.hash.slice(1);
    if (id && !document.getElementById(id)) location.replace(`/start#${id}`);
  }, []);
  return null;
}
