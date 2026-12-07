/** Pure logic, so `node --test` can run it. */
import { DISPOSABLE_DOMAINS } from "./disposable-domains.ts";

const listed = new Set(DISPOSABLE_DOMAINS);

/** True when the address belongs to a throwaway inbox service. */
export function isDisposableEmail(email: string | null | undefined): boolean {
  const domain = email
    ?.slice(email.lastIndexOf("@") + 1)
    .trim()
    .toLowerCase()
    .replace(/\.+$/, "");
  if (!domain) return false;
  // Check the domain and each parent, but never a bare ending such as "com".
  const labels = domain.split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    if (listed.has(labels.slice(i).join("."))) return true;
  }
  return false;
}
