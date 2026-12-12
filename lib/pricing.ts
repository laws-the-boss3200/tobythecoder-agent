export type PricingPlan = {
  name: string;
  monthlyPrice: number;
  yearlyPrice: number;
  yearlyNote: string;
  detail: string;
  ctaLabel: string;
  ctaHref: string;
  featured?: boolean;
};

/** One line under the section title, above the cards. */
export const PRICING_NOTE =
  "Free while Toby is in beta. Paid plans start when billing opens — nothing to pay today.";

/** The plans shown on the marketing page. Every price on the page reads from here. */
export const PRICING_PLANS: readonly PricingPlan[] = [
  {
    name: "Solo",
    monthlyPrice: 19,
    yearlyPrice: 190,
    yearlyNote: "2 months free",
    detail: "For one project at a time.",
    ctaLabel: "Start a task",
    ctaHref: "/chat",
  },
  {
    name: "Studio",
    monthlyPrice: 49,
    yearlyPrice: 490,
    yearlyNote: "2 months free",
    detail: "For a few projects side by side.",
    ctaLabel: "Start a task",
    ctaHref: "/chat",
    featured: true,
  },
  {
    name: "Agency",
    monthlyPrice: 149,
    yearlyPrice: 1490,
    yearlyNote: "2 months free",
    detail: "For client work at volume.",
    ctaLabel: "Start a task",
    ctaHref: "/chat",
  },
];

/** "$19" — the big monthly price. */
export function formatMonthlyPrice(plan: PricingPlan): string {
  return `$${plan.monthlyPrice.toLocaleString("en-US")}`;
}

/** "$1,490" — the small yearly price. */
export function formatYearlyPrice(plan: PricingPlan): string {
  return `$${plan.yearlyPrice.toLocaleString("en-US")}`;
}
