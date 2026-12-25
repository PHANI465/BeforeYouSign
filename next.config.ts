import type { NextConfig } from "next";

export default {
  poweredByHeader: false,
  // Our own reader's files never change under the same number, so a browser only has to download them once.
  headers: async () => [{ source: "/reader/:version/:file", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }],
} satisfies NextConfig;
