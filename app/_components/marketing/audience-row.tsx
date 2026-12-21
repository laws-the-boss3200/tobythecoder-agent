import { AUDIENCE_CARDS } from "@/lib/marketing";

const cardClass =
  "flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm";

/** Who Toby is for: founders, repo owners and agencies, in one row. */
export function AudienceRow() {
  return (
    <section
      aria-labelledby="audience-title"
      className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8 sm:pb-24"
    >
      <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="audience-title">
        Built for three people who ship.
      </h2>
      <ul className="mt-8 grid gap-4 sm:grid-cols-3">
        {AUDIENCE_CARDS.map((card) => (
          <li className={cardClass} key={card.title}>
            <h3 className="text-lg font-medium text-white">{card.title}</h3>
            <p className="text-sm leading-6 text-white">{card.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
