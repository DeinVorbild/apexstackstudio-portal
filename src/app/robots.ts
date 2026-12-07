import type { MetadataRoute } from "next";

/** Das Panel gehört in keine Suchmaschine. */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
