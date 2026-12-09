import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthForm } from "@/app/_components/auth-form";
import { AuthShell } from "@/app/_components/auth-shell";
import { auth, isGoogleAuthEnabled } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to Toby the Coder with your email and password or with Google.",
};

export default async function LoginPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) redirect("/chat");

  return (
    <AuthShell description="Your account keeps your sessions together." title="Sign in">
      <AuthForm googleEnabled={isGoogleAuthEnabled} mode="signin" />
    </AuthShell>
  );
}
