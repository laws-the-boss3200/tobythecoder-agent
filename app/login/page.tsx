import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ElectrifiedBackground } from "@/app/_components/electrified-background";
import { SignInOptions } from "@/app/_components/sign-in-options";
import { SiteFooter } from "@/app/_components/site-chrome";
import { auth, isGoogleAuthEnabled } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to Toby the Coder with Vercel.",
};

export default async function LoginPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) redirect("/chat");

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <ElectrifiedBackground />
      <div className="relative z-10 flex min-h-dvh flex-col">
        <main className="flex flex-1 items-center justify-center px-5 py-12 text-foreground sm:px-8">
          <div className="flex w-full max-w-[26rem] flex-col gap-6 rounded-2xl border border-[color:var(--brand-purple)]/50 bg-[color:var(--brand-purple)]/[0.16] p-6 shadow-[0_0_70px_-18px_rgba(106,63,160,0.7)] backdrop-blur-md sm:p-8">
            <div className="flex flex-col gap-2">
              <Link
                className="section-label text-[11px] font-medium tracking-[0.35em] uppercase transition hover:text-white"
                href="/"
              >
                Toby the Coder
              </Link>
              <h1 className="text-2xl font-semibold tracking-tight text-white">Sign in</h1>
              <p className="text-sm leading-6 text-white">
                Your account keeps your sessions together. Sign in with Vercel — no extra password
                to remember.
              </p>
            </div>
            <SignInOptions googleEnabled={isGoogleAuthEnabled} />
            <p className="text-xs leading-5 text-white">
              By continuing you agree to the{" "}
              <Link className="text-white underline underline-offset-4" href="/terms">
                terms
              </Link>{" "}
              and the{" "}
              <Link className="text-white underline underline-offset-4" href="/privacy">
                privacy policy
              </Link>
              .
            </p>
          </div>
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}
