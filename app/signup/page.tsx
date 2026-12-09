import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthForm } from "@/app/_components/auth-form";
import { AuthShell } from "@/app/_components/auth-shell";
import { auth, isGoogleAuthEnabled } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create a Toby the Coder account with your email and password or with Google.",
};

export default async function SignupPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) redirect("/chat");

  return (
    <AuthShell
      description="Make an account with your email address. It keeps your sessions together."
      title="Create account"
    >
      <AuthForm googleEnabled={isGoogleAuthEnabled} mode="signup" />
    </AuthShell>
  );
}
