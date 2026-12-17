import type { Metadata } from "next";
import { AuthShell } from "@/app/_components/auth-shell";
import { ResetPasswordForm } from "@/app/_components/reset-password-form";

export const metadata: Metadata = {
  description: "Choose a new password for your Toby the Coder account.",
  title: "Reset password",
  robots: { follow: false, index: false },
};

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly error?: string; readonly token?: string }>;
}) {
  const query = await searchParams;
  const token = typeof query.token === "string" && query.token.length > 0 ? query.token : undefined;
  const error = typeof query.error === "string" ? query.error : undefined;

  return (
    <AuthShell
      description="Pick a new password. The reset link works once and expires one hour after it was sent."
      title="Reset password"
    >
      <ResetPasswordForm initialError={error} token={token} />
    </AuthShell>
  );
}
