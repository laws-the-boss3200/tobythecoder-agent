import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { AnalyticsBeacon } from "@/app/_components/analytics-beacon";
import { TooltipProvider } from "@/components/ui/tooltip";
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

const SHARE_TITLE = "Toby the Coder — builds and fixes software from plain English";
const SHARE_DESCRIPTION =
  "An AI coding agent that plans, builds, runs, tests and fixes code in an isolated sandbox. New apps or existing GitHub repos. Nothing is called done until tests pass.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Toby the Coder", template: "%s — Toby the Coder" },
  description:
    "Toby the Coder builds and fixes software from plain English: understand, plan, build, run, test, fix, deliver. New apps or existing GitHub repos.",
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
