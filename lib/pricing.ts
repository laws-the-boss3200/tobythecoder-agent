export type PricingPlan = {
  name: string;
  monthlyPrice: number;
  yearlyPrice: number;
  yearlyNote: string;
  detail: string;
  /** Chat messages this plan may send per day. A number on the tier, not a table. */
  dailyMessages: number;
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
    dailyMessages: 50,
    ctaLabel: "Start a task",
    ctaHref: "/chat",
  },
  {
    name: "Studio",
    monthlyPrice: 49,
    yearlyPrice: 490,
    yearlyNote: "2 months free",
    detail: "For a few projects side by side.",
    dailyMessages: 150,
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
    dailyMessages: 500,
    ctaLabel: "Start a task",
    ctaHref: "/chat",
  },
];

/**
 * The daily message limit a plan name buys, or undefined for a free account or
 * a name no tier carries. A free account uses the free limit in
 * agent/lib/spend-limits.ts.
 */
export function dailyMessageLimitForPlan(planName: string | null | undefined): number | undefined {
  if (planName === null || planName === undefined) return undefined;

  const wanted = planName.trim().toLowerCase();
  return PRICING_PLANS.find((plan) => plan.name.toLowerCase() === wanted)?.dailyMessages;
}

/** "$19" — the big monthly price. */
export function formatMonthlyPrice(plan: PricingPlan): string {
  return `$${plan.monthlyPrice.toLocaleString("en-US")}`;
}

/** "$1,490" — the small yearly price. */
export function formatYearlyPrice(plan: PricingPlan): string {
  return `$${plan.yearlyPrice.toLocaleString("en-US")}`;
}
