import Link from "next/link";
import { ElectrifiedBackground } from "@/app/_components/electrified-background";
import { SiteFooter, SiteHeader } from "@/app/_components/site-chrome";

/** Shown with a 401 status when a signed-out person opens /settings/connections. */
export default function ConnectionsUnauthorized() {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <ElectrifiedBackground />
      <div className="relative z-10 flex min-h-dvh flex-col">
        <SiteHeader />
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-5 py-14 sm:px-8">
          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Sign in to see your connections
          </h1>
          <p className="mt-4 text-sm leading-7 text-white sm:text-base">
            Connections belong to an account. Sign in to connect GitHub, or create an account
            first.
          </p>
          <p className="mt-6 flex gap-4 text-sm text-white">
            <Link
              className="rounded-full bg-[color:var(--brand-gold)] px-5 py-2 font-medium text-[#1a1205]"
              href="/login"
            >
              Sign in
            </Link>
            <Link className="underline underline-offset-4" href="/signup">
              Create account
            </Link>
          </p>
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}
