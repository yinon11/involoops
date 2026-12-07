import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

/**
 * AES-256-GCM encryption for a business's clearing-provider credentials.
 *
 * Mirrors `src/lib/shaam/token-crypto.ts` deliberately, down to the key
 * derivation: one reviewed implementation of this, re-used, beats two
 * slightly different ones.
 *
 * Key derivation:
 *   - First preference: SHA-256(`PAYMENT_CREDENTIALS_ENCRYPTION_SECRET`).
 *   - Fallback: SHA-256(`"payments:" + AUTH_SECRET`) — the salt prefix
 *     namespaces the key so it can never collide with the SHAAM-token,
 *     BYOK or MFA keys derived from the same secret.
 *
 * The whole credential set is encrypted as one JSON object rather than
 * column-per-field, so a provider with different fields needs no migration.
 *
 * Decryption throws when the GCM auth tag mismatches. That is the point:
 * a tampered or key-rotated row fails loudly instead of handing a provider
 * half a credential.
 */

const ALGORITHM = "aes-256-gcm" as const;
const IV_BYTES = 12;
const KEY_SALT_PREFIX = "payments:";

let cachedKey: Buffer | undefined;

function deriveKey(): Buffer {
  if (cachedKey) return cachedKey;
  const primary = process.env.PAYMENT_CREDENTIALS_ENCRYPTION_SECRET;
  if (primary && primary.trim().length > 0) {
    cachedKey = createHash("sha256").update(primary, "utf8").digest();
    return cachedKey;
  }
  const fallback = process.env.AUTH_SECRET;
  if (!fallback || fallback.trim().length === 0) {
    throw new Error(
      "Payment credential encryption requires PAYMENT_CREDENTIALS_ENCRYPTION_SECRET (preferred) or AUTH_SECRET. Neither is set.",
    );
  }
  cachedKey = createHash("sha256")
    .update(KEY_SALT_PREFIX + fallback, "utf8")
    .digest();
  return cachedKey;
}

export interface EncryptedCredentials {
  ciphertext: string;
  iv: string;
  tag: string;
}

export function encryptCredentials(
  credentials: Record<string, string>,
): EncryptedCredentials {
  const plaintext = JSON.stringify(credentials);
  const key = deriveKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ct = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  return {
    ciphertext: ct.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptCredentials(
  stored: Partial<EncryptedCredentials> | null | undefined,
): Record<string, string> {
  if (!stored?.ciphertext || !stored.iv || !stored.tag) {
    throw new Error(
      "decryptCredentials: connection has no stored credentials (disabled or never saved)",
    );
  }
  const key = deriveKey();
  const decipher = createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(stored.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(stored.tag, "base64"));
  const pt = Buffer.concat([
    decipher.update(Buffer.from(stored.ciphertext, "base64")),
    decipher.final(),
  ]);
  const parsed: unknown = JSON.parse(pt.toString("utf8"));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("decryptCredentials: payload is not a credential object");
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

/** 128 bits of URL-safe randomness for the per-connection callback token. */
export function generateWebhookToken(): string {
  return randomBytes(16).toString("base64url");
}
