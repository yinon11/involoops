/**
 * `SIGNUPS=off` stops this deployment creating accounts: the register form,
 * a first Google sign-in and the mobile app's Google sign-in are all refused.
 * Existing accounts still sign in, and an admin can still add a user from
 * Admin > Users. The sandbox stack sets it in its compose file.
 */
export function signupsClosed(): boolean {
  return process.env.SIGNUPS?.trim().toLowerCase() === "off";
}
