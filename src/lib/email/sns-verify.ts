/**
 * Verify that a message posted to `/api/webhooks/ses` really came from Amazon
 * SNS. The route is public, so without this anyone could post bounce or
 * complaint events, or a `SubscriptionConfirmation` whose `SubscribeURL` the
 * server would then fetch.
 *
 * https://docs.aws.amazon.com/sns/latest/dg/sns-verify-signature-of-message.html
 */
import { createVerify } from "node:crypto";

export interface SnsEnvelope {
  Type?: string;
  MessageId?: string;
  Token?: string;
  TopicArn?: string;
  Subject?: string;
  Message?: string;
  Timestamp?: string;
  SubscribeURL?: string;
  SignatureVersion?: string;
  Signature?: string;
  SigningCertURL?: string;
}

/** `sns.<region>.amazonaws.com` (and the China partition). */
const SNS_HOST = /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/;

/** True for an https URL on an SNS host. Used for the cert and SubscribeURL. */
export function isSnsUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && SNS_HOST.test(url.hostname) && !url.port;
  } catch {
    return false;
  }
}

const NOTIFICATION_FIELDS = ["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"] as const;
const SUBSCRIPTION_FIELDS = ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"] as const;

/** The canonical string SNS signs. Exported for tests. */
export function snsStringToSign(msg: SnsEnvelope): string | null {
  const fields =
    msg.Type === "Notification"
      ? NOTIFICATION_FIELDS
      : msg.Type === "SubscriptionConfirmation" || msg.Type === "UnsubscribeConfirmation"
        ? SUBSCRIPTION_FIELDS
        : null;
  if (!fields) return null;
  let out = "";
  for (const key of fields) {
    const value = msg[key];
    if (value === undefined || value === null) {
      // Subject is optional on notifications; every other field is required.
      if (key === "Subject") continue;
      return null;
    }
    out += `${key}\n${value}\n`;
  }
  return out;
}

const certCache = new Map<string, string>();
const CERT_CACHE_MAX = 20;

async function fetchCert(url: string): Promise<string | null> {
  const cached = certCache.get(url);
  if (cached) return cached;
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(5_000) });
  if (!res.ok) return null;
  const pem = await res.text();
  if (!pem.includes("-----BEGIN CERTIFICATE-----")) return null;
  if (certCache.size >= CERT_CACHE_MAX) certCache.clear();
  certCache.set(url, pem);
  return pem;
}

/**
 * When `SES_SNS_TOPIC_ARN` is set (comma-separated for several), only those
 * topics are accepted. Unset accepts any topic SNS signed, which still stops
 * forged posts but not one from another AWS account's topic.
 */
function topicAllowed(arn: string | undefined): boolean {
  const raw = process.env.SES_SNS_TOPIC_ARN?.trim();
  if (!raw) return true;
  const allowed = raw.split(",").map((s) => s.trim()).filter(Boolean);
  return !!arn && allowed.includes(arn);
}

export async function verifySnsMessage(msg: SnsEnvelope): Promise<boolean> {
  if (!msg.Signature || !isSnsUrl(msg.SigningCertURL)) return false;
  if (!topicAllowed(msg.TopicArn)) return false;
  const algorithm =
    msg.SignatureVersion === "1" ? "RSA-SHA1" : msg.SignatureVersion === "2" ? "RSA-SHA256" : null;
  if (!algorithm) return false;
  const toSign = snsStringToSign(msg);
  if (toSign === null) return false;
  try {
    const pem = await fetchCert(msg.SigningCertURL!);
    if (!pem) return false;
    const verifier = createVerify(algorithm);
    verifier.update(toSign, "utf8");
    return verifier.verify(pem, msg.Signature, "base64");
  } catch (err) {
    console.error("[sns-verify] verification failed", err);
    return false;
  }
}
