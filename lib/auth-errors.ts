/**
 * The words the sign-in and sign-up forms show. Kept out of the component so a
 * test can check each case without a browser.
 */
import { MIN_PASSWORD_LENGTH } from "./auth-options.ts";

/**
 * Wrong password and unknown email give one message on purpose: Better Auth
 * answers both with the same error, so the form cannot be used to discover
 * which email addresses have an account.
 */
export const WRONG_CREDENTIALS = "Email or password is incorrect.";

export function signInErrorMessage(code?: string): string {
  if (code === "INVALID_EMAIL") return "Enter a valid email address.";
  if (code === "TOO_MANY_REQUESTS") return "Too many attempts. Wait a minute and try again.";
  return WRONG_CREDENTIALS;
}

export function signUpErrorMessage(code?: string): string {
  // Better Auth 1.7 answers USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL; older
  // builds answer USER_ALREADY_EXISTS.
  if (code?.startsWith("USER_ALREADY_EXISTS")) {
    return "An account with this email already exists. Sign in instead.";
  }
  if (code === "INVALID_EMAIL") return "Enter a valid email address.";
  if (code === "PASSWORD_TOO_SHORT") {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (code === "TOO_MANY_REQUESTS") return "Too many attempts. Wait a minute and try again.";
  return "Could not create the account. Try again.";
}

/** The form checks the length before it sends, so a short password is named at once. */
export function passwordLengthError(password: string): string | undefined {
  if (password.length >= MIN_PASSWORD_LENGTH) return undefined;
  return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
}

/** Better Auth stores a display name, and the form asks only for email and password. */
export function nameFromEmail(email: string): string {
  const [local] = email.split("@");
  return local || email;
}

/** A simple email shape check the client can run before calling the API. */
export function isEmailAddress(value: string): boolean {
  const email = value.trim();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** The forgot-password form's message for a failed request. */
export function requestResetErrorMessage(code?: string): string {
  if (code === "RESET_PASSWORD_DISABLED") {
    return "Password reset email is not set up on this deployment. Contact support instead.";
  }
  if (code === "INVALID_EMAIL") return "Enter a valid email address.";
  return "Could not send the reset email. Try again in a minute.";
}

/** The reset-password form's message for a rejected token or password. */
export function resetPasswordErrorMessage(code?: string, message?: string): string {
  if (code === "INVALID_TOKEN") {
    return "This reset link is invalid or has expired. Request a new one.";
  }
  if (code === "PASSWORD_TOO_SHORT" || /too short/i.test(message ?? "")) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (code === "PASSWORD_TOO_LONG" || /too long/i.test(message ?? "")) {
    return "That password is too long.";
  }
  return "Could not reset the password. Try again.";
}
