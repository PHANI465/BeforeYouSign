import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** The same page and flag as icon.svg, without rounded corners, because phones round them. */
export default () =>
  new ImageResponse(
    (
      <svg width="180" height="180" viewBox="0 0 64 64">
        <path d="M0 0h64v64H0z" fill="#17453a" />
        <path d="M14 8h30v48H14z" fill="#fff" />
        <path d="M20 47h14" stroke="#1b2320" strokeWidth="3" />
        <path d="M20 19h18M20 27h18" stroke="#8a908d" strokeWidth="3" />
        <path d="M27 40l8-8h23v16H35z" fill="#c3202f" />
      </svg>
    ),
    size,
  );
