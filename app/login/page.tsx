import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/app/_components/auth-form";
import { AuthShell } from "@/app/_components/auth-shell";
import { isGoogleAuthEnabled } from "@/lib/auth";
import { getServerSession } from "@/lib/server-session";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to Toby the Coder with your email and password or with Google.",
  alternates: { canonical: "/login" },
};

export default async function LoginPage() {
  const session = await getServerSession();
  if (session) redirect("/chat");

  return (
    <AuthShell description="Your account keeps your sessions together." title="Sign in">
      <AuthForm googleEnabled={isGoogleAuthEnabled} mode="signin" />
    </AuthShell>
  );
}
