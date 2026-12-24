import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/app/_components/auth-form";
import { AuthShell } from "@/app/_components/auth-shell";
import { isGoogleAuthEnabled } from "@/lib/auth";
import { getServerSession } from "@/lib/server-session";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create a Toby the Coder account with your email and password or with Google.",
  alternates: { canonical: "/signup" },
};

export default async function SignupPage() {
  const session = await getServerSession();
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
