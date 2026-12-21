"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  formatMonthlyPrice,
  formatYearlyPrice,
  type PricingPlan,
} from "@/lib/pricing";

type Billing = "monthly" | "yearly";

/**
 * The three plans with a monthly / yearly toggle. Every price comes from
 * lib/pricing.ts and every button opens the workspace, the only path that
 * exists today. No checkout is linked that does not exist.
 */
export function PricingCards({ plans }: { readonly plans: readonly PricingPlan[] }) {
  const [billing, setBilling] = useState<Billing>("monthly");

  return (
    <div className="flex flex-col gap-6">
      <div
        aria-label="Billing period"
        className="inline-flex w-fit rounded-full border border-white/15 bg-white/[0.04] p-1"
        role="group"
      >
        {(
          [
            { id: "monthly", label: "Monthly" },
            { id: "yearly", label: "Yearly" },
          ] as const
        ).map((option) => (
          <button
            aria-pressed={billing === option.id}
            className={`rounded-full px-4 py-1.5 text-sm transition focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)] ${
              billing === option.id
                ? "bg-[color:var(--brand-purple)] font-medium text-white"
                : "text-white hover:bg-white/10"
            }`}
            key={option.id}
            onClick={() => setBilling(option.id)}
            type="button"
          >
            {option.label}
          </button>
        ))}
      </div>

      <ul className="grid gap-4 sm:grid-cols-3">
        {plans.map((plan) => (
          <li
            className={`flex flex-col rounded-2xl border p-6 backdrop-blur-sm ${
              plan.featured
                ? "bg-[color:var(--brand-purple)]/[0.14] shadow-[0_0_70px_-30px_rgba(106,63,160,0.9)] ring-1 ring-[color:var(--brand-purple)]/60"
                : "border-white/10 bg-white/[0.04]"
            }`}
            key={plan.name}
          >
            <h3 className="text-lg font-medium text-white">{plan.name}</h3>
            <p className="mt-4 flex items-baseline gap-1 text-white">
              <span className="text-4xl font-semibold tracking-tight sm:text-5xl">
                {billing === "monthly" ? formatMonthlyPrice(plan) : formatYearlyPrice(plan)}
              </span>
              <span className="text-sm">{billing === "monthly" ? "/mo" : "/yr"}</span>
            </p>
            <p className="mt-1 text-sm leading-6 text-white">
              {billing === "monthly"
                ? `or ${formatYearlyPrice(plan)} a year — ${plan.yearlyNote}`
                : `${formatMonthlyPrice(plan)} a month — ${plan.yearlyNote}`}
            </p>
            <p className="mt-4 text-sm leading-6 text-white">{plan.detail}</p>
            <Button asChild className="mt-6 w-full" size="lg">
              <Link href={plan.ctaHref}>{plan.ctaLabel}</Link>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
