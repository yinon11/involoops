/**
 * Who may get an email back when invoice intake rejects a message.
 *
 * Rule: an address Involoops does not recognise is ignored. It never gets a
 * reply, whatever the outcome. The From header is whatever the sender typed, and
 * the intake mailbox also receives spam and automated reports (Amazon SES
 * complaint reports among them), so answering strangers mails them from our
 * domain.
 *
 * Kept free of DB and Gmail imports so it can be tested directly.
 */

/** Addresses that are never answered, even if someone registered them. */
export function isReplyableSenderAddress(
  address: string,
  inboxAddress: string,
): boolean {
  const lower = address.toLowerCase();
  if (lower === inboxAddress.toLowerCase()) return false;
  if (lower.startsWith("noreply") || lower.startsWith("no-reply")) return false;
  if (lower.includes("mailer-daemon") || lower.includes("postmaster@")) return false;
  return true;
}

/**
 * The address to send the sender's failure notice to, or `null` to stay silent.
 * A lookup error propagates, so an unconfirmed sender is never answered.
 */
export async function senderToReplyTo(params: {
  fromAddress: string | null | undefined;
  inboxAddress: string;
  isRecognized: (address: string) => Promise<boolean>;
}): Promise<string | null> {
  const address = params.fromAddress?.trim();
  if (!address) return null;
  if (!isReplyableSenderAddress(address, params.inboxAddress)) return null;
  return (await params.isRecognized(address)) ? address : null;
}
