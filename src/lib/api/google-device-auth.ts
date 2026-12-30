import { isDisposableEmail } from "@/lib/email/disposable";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, users } from "@/db/schema";
import { assignFreePlan } from "@/lib/assign-free-plan";
import { sendNewUserSignupNotification } from "@/lib/email/transactional";
import { getPublicAppOrigin } from "@/lib/public-app-origin";
import { ApiError } from "./errors";
import { signupsClosed } from "@/lib/auth/signups";
import { issueDeviceSession, type IssuedDeviceTokens } from "./device-session";

/**
 * Same refusal the website shows for OAuthAccountNotLinked. Google is not
 * attached to an email that already has a password.
 */
export const GOOGLE_ACCOUNT_NOT_LINKED =
  "This email is already registered with a password. Sign in with email and password, or use a different Google account.";

const GOOGLE_ISSUERS = new Set([
  "accounts.google.com",
  "https://accounts.google.com",
]);

export function googleOAuthConfigured(): boolean {
  return Boolean(process.env.AUTH_GOOGLE_ID?.trim() && process.env.AUTH_GOOGLE_SECRET?.trim());
}

export function googleDeviceRedirectUri(request: Request): string {
  return `${getPublicAppOrigin(request)}/api/v1/auth/google/callback`;
}

type GoogleIdentity = {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
};

/**
 * The ID token is decoded, not re-verified against Google's certificates.
 * It was returned by Google's token endpoint over TLS in this same request,
 * in exchange for a code that only this client secret can redeem.
 */
function identityFromIdToken(idToken: string, clientId: string): GoogleIdentity {
  const parts = idToken.split(".");
  if (parts.length !== 3 || !parts[1]) {
    throw new ApiError({
      code: "invalid_key",
      status: 401,
      title: "Google sign-in failed",
    });
  }
  let claims: {
    iss?: unknown;
    aud?: unknown;
    exp?: unknown;
    sub?: unknown;
    email?: unknown;
    email_verified?: unknown;
    name?: unknown;
  };
  try {
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    throw new ApiError({
      code: "invalid_key",
      status: 401,
      title: "Google sign-in failed",
    });
  }
  const audOk =
    claims.aud === clientId ||
    (Array.isArray(claims.aud) && claims.aud.includes(clientId));
  const emailVerified =
    claims.email_verified === true || claims.email_verified === "true";
  if (
    typeof claims.iss !== "string" ||
    !GOOGLE_ISSUERS.has(claims.iss) ||
    !audOk ||
    typeof claims.exp !== "number" ||
    claims.exp * 1000 <= Date.now() ||
    typeof claims.sub !== "string" ||
    !claims.sub ||
    typeof claims.email !== "string" ||
    !claims.email.includes("@") ||
    !emailVerified
  ) {
    throw new ApiError({
      code: "invalid_key",
      status: 401,
      title: "Google sign-in failed",
    });
  }
  const name = typeof claims.name === "string" ? claims.name.trim().slice(0, 255) : "";
  return {
    sub: claims.sub,
    email: claims.email.toLowerCase(),
    emailVerified: true,
    name: name || null,
  };
}

async function exchangeCode(input: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<GoogleIdentity> {
  const clientId = process.env.AUTH_GOOGLE_ID?.trim() ?? "";
  const clientSecret = process.env.AUTH_GOOGLE_SECRET?.trim() ?? "";
  if (!clientId || !clientSecret) {
    throw new ApiError({
      code: "upstream_unavailable",
      status: 503,
      title: "Google sign-in is not configured",
    });
  }
  const body = new URLSearchParams({
    code: input.code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: input.redirectUri,
    grant_type: "authorization_code",
    code_verifier: input.codeVerifier,
  });
  let response: Response;
  try {
    response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
  } catch (err) {
    console.error("[device-google] token endpoint unreachable", err);
    throw new ApiError({
      code: "upstream_unavailable",
      status: 503,
      title: "Google sign-in failed",
    });
  }
  if (!response.ok) {
    throw new ApiError({
      code: "invalid_key",
      status: 401,
      title: "Google sign-in failed",
    });
  }
  const json = (await response.json()) as { id_token?: unknown };
  if (typeof json.id_token !== "string") {
    throw new ApiError({
      code: "invalid_key",
      status: 401,
      title: "Google sign-in failed",
    });
  }
  return identityFromIdToken(json.id_token, clientId);
}

function notLinked(): ApiError {
  return new ApiError({
    code: "conflict",
    status: 409,
    title: GOOGLE_ACCOUNT_NOT_LINKED,
  });
}

function isUniqueViolation(err: unknown): boolean {
  const code =
    (err as { code?: string })?.code ??
    (err as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}

/**
 * Find or create the user the way the website's Google button does, then
 * issue a phone session. MFA is not asked here: a Google sign-in has
 * already passed Google's own second factor, matching `auth.ts`.
 */
export async function loginWithGoogleCode(input: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  deviceName: string;
  ip: string;
  locale: "en" | "he" | null;
}): Promise<IssuedDeviceTokens & { user: { id: string; email: string; name: string | null; locale: "en" | "he" } }> {
  const identity = await exchangeCode(input);

  const linked = await db
    .select({ userId: accounts.userId })
    .from(accounts)
    .where(
      and(eq(accounts.provider, "google"), eq(accounts.providerAccountId, identity.sub)),
    )
    .limit(1);

  let userId = linked[0]?.userId ?? null;
  let created = false;

  if (!userId) {
    try {
      const createdId = await db.transaction(async (tx) => {
        const [byEmail] = await tx
          .select({ id: users.id })
          .from(users)
          .where(sql`lower(${users.email}) = ${identity.email}`)
          .limit(1);
        if (byEmail) throw notLinked();
        if (signupsClosed()) {
          throw new ApiError({
            code: "validation_failed",
            status: 422,
            title: "New accounts can't be created here.",
          });
        }
        if (isDisposableEmail(identity.email)) {
          throw new ApiError({
            code: "validation_failed",
            status: 422,
            title:
              "Temporary email addresses can't be used to sign up. Use your regular address.",
          });
        }

        const [row] = await tx
          .insert(users)
          .values({
            email: identity.email,
            name: identity.name,
            emailVerified: new Date(),
            preferredLocale: input.locale,
          })
          .returning({ id: users.id });
        if (!row) {
          throw new ApiError({
            code: "internal_error",
            status: 500,
            title: "Could not create the account",
          });
        }
        await tx.insert(accounts).values({
          userId: row.id,
          type: "oidc",
          provider: "google",
          providerAccountId: identity.sub,
        });
        return row.id;
      });
      userId = createdId;
      created = true;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (!isUniqueViolation(err)) throw err;
      const [again] = await db
        .select({ userId: accounts.userId })
        .from(accounts)
        .where(
          and(
            eq(accounts.provider, "google"),
            eq(accounts.providerAccountId, identity.sub),
          ),
        )
        .limit(1);
      if (!again) throw notLinked();
      userId = again.userId;
    }
  }

  if (!userId) throw notLinked();

  if (created) {
    try {
      await assignFreePlan(userId);
    } catch (err) {
      console.error("[device-google] free plan assignment failed", err);
    }
    try {
      const result = await sendNewUserSignupNotification({
        name: identity.name,
        email: identity.email,
        provider: "google",
      });
      if (!result.ok) {
        console.error("[device-google] signup notify failed", result.error);
      }
    } catch (err) {
      console.error("[device-google] signup notify threw", err);
    }
  } else if (identity.emailVerified) {
    await db
      .update(users)
      .set({ emailVerified: new Date() })
      .where(and(eq(users.id, userId), isNull(users.emailVerified)));
  }

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      preferredLocale: users.preferredLocale,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) {
    throw new ApiError({
      code: "invalid_key",
      status: 401,
      title: "Google sign-in failed",
    });
  }

  const tokens = await issueDeviceSession({
    userId: user.id,
    deviceName: input.deviceName,
    ip: input.ip,
  });
  return {
    ...tokens,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      locale: user.preferredLocale === "en" ? "en" : "he",
    },
  };
}
