import type { MetadataRoute } from "next";
import { SITE } from "../src/site/links.ts";

export default (): MetadataRoute.Robots => ({ rules: { userAgent: "*", allow: "/", disallow: "/api/" }, sitemap: `${SITE}/sitemap.xml` });
