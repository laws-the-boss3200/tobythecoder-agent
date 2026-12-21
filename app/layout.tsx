import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { AnalyticsBeacon } from "@/app/_components/analytics-beacon";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PRICING_PLANS } from "@/lib/pricing";
import { PRODUCT_NAME, SITE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";
import "./globals.css";

const sans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: "variable",
  display: "swap",
});

const mono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: "variable",
  display: "swap",
});

const SHARE_TITLE = "Toby the Coder — AI coding agent that tests before it calls it done";
const SHARE_DESCRIPTION =
  "Say what you want. Toby builds it, runs it, tests it. It plans the work, writes the code, runs the app in a sandbox and tests it, then fixes failures before it says done. You get a preview or a pull request and a proof receipt.";

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  applicationCategory: "DeveloperApplication",
  description: SHARE_DESCRIPTION,
  name: PRODUCT_NAME,
  offers: PRICING_PLANS.flatMap((plan) => [
    {
      "@type": "Offer",
      name: `${plan.name} monthly`,
      price: String(plan.monthlyPrice),
      priceCurrency: "USD",
    },
    {
      "@type": "Offer",
      name: `${plan.name} yearly`,
      price: String(plan.yearlyPrice),
      priceCurrency: "USD",
    },
  ]),
  operatingSystem: "Web",
  url: SITE_URL,
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SHARE_TITLE, template: "%s — Toby the Coder" },
  description: SHARE_DESCRIPTION,
  applicationName: PRODUCT_NAME,
  authors: [{ name: "Toby the Coder", url: SITE_URL }],
  creator: "Toby the Coder",
  openGraph: {
    description: SHARE_DESCRIPTION,
    locale: "en_US",
    siteName: PRODUCT_NAME,
    title: SHARE_TITLE,
    type: "website",
    url: SITE_URL,
  },
  twitter: {
    card: "summary_large_image",
    description: SHARE_DESCRIPTION,
    title: SHARE_TITLE,
  },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  initialScale: 1,
  themeColor: "#07040C",
  width: "device-width",
};

// The page and Eve routes validate the generated app's Better Auth session.
export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html className={cn(sans.variable, mono.variable)} lang="en">
      <head>
        <link rel="manifest" href="/manifest.json" />
      </head>
      <body>
        <a
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-[color:var(--brand-gold)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-black"
          href="#main-content"
        >
          Skip to main content
        </a>
        <script
          dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
          type="application/ld+json"
        />
        <TooltipProvider>
          <div id="main-content" tabIndex={-1}>
            {children}
          </div>
          <AnalyticsBeacon />
        </TooltipProvider>
      </body>
    </html>
  );
}
