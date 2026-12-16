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
