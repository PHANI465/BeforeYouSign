import type { MetadataRoute } from "next";
import { PAGES, SITE } from "../src/site/links.ts";

export default (): MetadataRoute.Sitemap => ["", ...PAGES.map(({ href }) => href)].map((path) => ({ url: `${SITE}${path}` }));
