import assert from "node:assert/strict";
import { test } from "node:test";

import {
  PRICING_NOTE,
  PRICING_PLANS,
  formatMonthlyPrice,
  formatYearlyPrice,
} from "../lib/pricing.ts";

test("the page shows the three plans, in order", () => {
  assert.deepEqual(
    PRICING_PLANS.map((plan) => plan.name),
    ["Solo", "Studio", "Agency"],
  );
});

test("each plan carries the agreed monthly and yearly price", () => {
  const prices = PRICING_PLANS.map((plan) => ({
    name: plan.name,
    monthly: plan.monthlyPrice,
    yearly: plan.yearlyPrice,
  }));

  assert.deepEqual(prices, [
    { name: "Solo", monthly: 19, yearly: 190 },
    { name: "Studio", monthly: 49, yearly: 490 },
    { name: "Agency", monthly: 149, yearly: 1490 },
  ]);
});

test("every yearly price is ten months of the monthly price", () => {
  for (const plan of PRICING_PLANS) {
    assert.equal(plan.yearlyPrice, plan.monthlyPrice * 10, `${plan.name} yearly price`);
    assert.equal(plan.yearlyNote, "2 months free", `${plan.name} yearly note`);
  }
});

test("prices render with a dollar sign and a thousands separator", () => {
  assert.deepEqual(
    PRICING_PLANS.map((plan) => [formatMonthlyPrice(plan), formatYearlyPrice(plan)]),
    [
      ["$19", "$190"],
      ["$49", "$490"],
      ["$149", "$1,490"],
    ],
  );
});

test("only Studio stands out, and every button starts a task", () => {
  assert.deepEqual(
    PRICING_PLANS.filter((plan) => plan.featured).map((plan) => plan.name),
    ["Studio"],
  );

  for (const plan of PRICING_PLANS) {
    assert.equal(plan.ctaLabel, "Start a task", `${plan.name} button label`);
    assert.equal(plan.ctaHref, "/chat", `${plan.name} button link`);
    assert.match(plan.detail, /\.$/, `${plan.name} detail line ends in a full stop`);
  }
});

test("the note under the title carries no free beta or billing-later line", () => {
  assert.equal(
    PRICING_NOTE,
    "Three plans, monthly or yearly. Yearly billing gives 2 months free.",
  );
  assert.doesNotMatch(PRICING_NOTE, /beta|billing opens|later/i);
});
