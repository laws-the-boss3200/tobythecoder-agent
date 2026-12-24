import { ReceiptCard } from "@/app/_components/marketing/receipt-card";
import type { Receipt } from "@/lib/db";
import { RECEIPT_PROMISES, RECEIPT_STRIP_NOTE } from "@/lib/marketing";

const cardClass =
  "flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm";

/**
 * The proof receipts section: three promises and the public sample receipt.
 * With no verified receipt in the store, no counts are shown and no badge is
 * claimed; the receipt card stays hidden until a real one exists.
 */
export function ReceiptSection({ receipt }: { readonly receipt: Receipt | null }) {
  return (
    <section
      aria-labelledby="receipts-title"
      className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 pb-16 sm:px-8 sm:pb-24"
      id="receipts"
    >
      <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="receipts-title">
        Every job leaves a receipt. Check it yourself.
      </h2>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
        A finished task gets a plain-English page with the request, the plan, test counts from that
        run and a shareable link. No test run means no Verified badge. A partial or stuck result is
        labelled Needs Attention and says exactly what was tried. {RECEIPT_STRIP_NOTE}
      </p>
      <div className={`mt-8 grid gap-4 lg:items-start ${receipt ? "lg:grid-cols-[1fr_1.15fr]" : ""}`}>
        <ul className="grid gap-4">
          {RECEIPT_PROMISES.map((promise) => (
            <li className={cardClass} key={promise.title}>
              <h3 className="text-lg font-medium text-white">{promise.title}</h3>
              <p className="text-sm leading-6 text-white">{promise.body}</p>
            </li>
          ))}
        </ul>
        {receipt ? (
          <ReceiptCard href={`/receipts/${encodeURIComponent(receipt.shareToken)}`} receipt={receipt} />
        ) : null}
      </div>
    </section>
  );
}
