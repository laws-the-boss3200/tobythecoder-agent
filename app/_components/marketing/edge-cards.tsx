import { EDGE_ITEMS } from "@/lib/marketing";

const cardClass =
  "flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm";

/** The five edge cards. Each carries a status chip so a card never overclaims. */
export function EdgeCards() {
  return (
    <section
      aria-labelledby="edge-title"
      className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8 sm:pb-24"
      id="edge"
    >
      <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="edge-title">
        The Edge
      </h2>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
        Five things that make Toby worth handing a real job. Each card says where it stands today.
      </p>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {EDGE_ITEMS.map((item) => (
          <li className={cardClass} key={item.title}>
            <span className="w-fit rounded-full border border-[color:var(--brand-gold)]/40 bg-[color:var(--brand-gold)]/10 px-3 py-1 text-[10px] font-medium tracking-[0.25em] text-white uppercase">
              {item.status}
            </span>
            <h3 className="text-base font-medium text-white">{item.title}</h3>
            <p className="text-sm leading-6 text-white">{item.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
