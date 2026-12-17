/** Brand values shared by server pages, API routes and metadata. */
export const PRODUCT_NAME = "Toby the Coder";
export const CONTACT_EMAIL = "3two.3200@gmail.com";
export const SITE_URL = "https://www.tobythecoder.space";

/** Public pages counted by first-party analytics. Signed-in and token pages are excluded. */
export const ANALYTICS_PATHS = [
  "/",
  "/how-it-works",
  "/repo-mode",
  "/pricing",
  "/contact",
  "/privacy",
  "/terms",
  "/login",
  "/signup",
  "/forgot-password",
] as const;
