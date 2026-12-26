import type { MetadataRoute } from "next";
import { ABOUT, MORE, SITE, TOOLS } from "../src/site/links.ts";

export default (): MetadataRoute.Sitemap => ["", ...[...TOOLS, ...ABOUT, ...MORE].map(({ href }) => href)].map((path) => ({ url: `${SITE}${path}` }));
