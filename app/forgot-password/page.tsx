import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/app/_components/forgot-password-form";
import { AuthShell } from "@/app/_components/auth-shell";
import { isPasswordResetEnabled } from "@/lib/auth";

export const metadata: Metadata = {
  description:
    "Request a password reset link for your Toby the Coder account, or contact support if email reset is not available.",
  title: "Forgot password",
  alternates: { canonical: "/forgot-password" },
};

export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      description="Enter the email address on your account. We will send a link to set a new password."
      title="Forgot password"
    >
      <ForgotPasswordForm enabled={isPasswordResetEnabled} />
    </AuthShell>
  );
}
