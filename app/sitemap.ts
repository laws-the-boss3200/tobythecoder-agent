import type { MetadataRoute } from "next";

const BASE_URL = "https://www.tobythecoder.space";

/** The public content pages. Signed-in pages and share links are left out on purpose. */
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return ([
    { url: `${BASE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${BASE_URL}/how-it-works`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE_URL}/repo-mode`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE_URL}/pricing`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE_URL}/contact`, changeFrequency: "yearly", priority: 0.5 },
    { url: `${BASE_URL}/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE_URL}/terms`, changeFrequency: "yearly", priority: 0.3 },
  ] as const).map((entry) => ({ ...entry, lastModified }));
}
