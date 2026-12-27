import { ImageResponse } from "next/og";
import { AD_AND_PAPERS } from "../src/site/example.ts";

export const alt = "BeforeYouSign: find the problems in a used car before you pay. An ad's claims next to what the papers say.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** What people see when someone shares a link to the site. */
export default () =>
  new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64, background: "#17453a", color: "#fff" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 34 }}>BeforeYouSign</div>
          <div style={{ marginTop: 14, fontSize: 68, lineHeight: 1.1, color: "#ffec9c" }}>Find the problems in a used car before you pay</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", color: "#1b2320", fontSize: 30 }}>
          {AD_AND_PAPERS.slice(0, 2).map(({ ad, paper }) => (
            <div key={paper} style={{ display: "flex" }}>
              <div style={{ width: 536, padding: "20px 28px", background: "#fff" }}>{`The ad: “${ad.join("")}”`}</div>
              <div style={{ width: 536, padding: "20px 28px", background: "#ffec9c" }}>{`The papers: ${paper}`}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
