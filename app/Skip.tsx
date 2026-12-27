"use client";

/** Lets keyboard users jump over the menu. It leaves the part after # alone, because the questions and forms use it. */
export const Skip = () => (
  <a
    href="#content"
    className="skip"
    onClick={(event) => {
      event.preventDefault();
      const page = document.getElementById("content");
      page?.focus({ preventScroll: true });
      page?.scrollIntoView();
    }}
  >
    Skip to the page
  </a>
);
