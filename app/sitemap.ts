import type { MetadataRoute } from "next";

const BASE_URL = "https://www.tobythecoder.space";

/** The public content pages. Signed-in pages and share links are left out on purpose. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${BASE_URL}/` },
    { url: `${BASE_URL}/privacy` },
    { url: `${BASE_URL}/terms` },
  ];
}
