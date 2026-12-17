import type { MetadataRoute } from "next";

/** The bare domain redirects to www, so www is the canonical host. */
const BASE_URL = "https://www.tobythecoder.space";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      // Signed-in pages, share links and the API add nothing to a search index.
      disallow: ["/api/", "/chat", "/projects", "/receipts/", "/s/", "/admin", "/storage", "/settings/"],
    },
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
