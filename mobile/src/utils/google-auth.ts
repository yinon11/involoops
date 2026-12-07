import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { apiUrl, loginWithGoogleCode, type GoogleSignInConfig } from "@/utils/api";
import type { Locale } from "@/constants/copy";
import type { Session } from "@/utils/session";

/**
 * Where Google's answer has to land.
 *
 * In a development or production build this is `involoops://auth`. Inside
 * Expo Go there is no such scheme — the project is hosted under Expo Go's
 * own `exp://<host>:8081/--/auth` — so the app tells the server which of the
 * two to bounce back to, carried in the OAuth `state`.
 */
function returnUrl(): string {
  try {
    return Linking.createURL("auth");
  } catch {
    return "involoops://auth";
  }
}

function base64urlFromBase64(value: string): string {
  return value.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64urlBytes(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return base64urlFromBase64(btoa(binary));
}

function base64urlText(value: string): string {
  return base64urlFromBase64(btoa(value));
}

function queryParam(url: string, key: string): string | null {
  const query = url.split("?")[1]?.split("#")[0];
  if (!query) return null;
  for (const part of query.split("&")) {
    const eq = part.indexOf("=");
    const name = decodeURIComponent(eq === -1 ? part : part.slice(0, eq));
    if (name !== key) continue;
    const raw = eq === -1 ? "" : part.slice(eq + 1);
    return decodeURIComponent(raw.replace(/\+/g, " "));
  }
  return null;
}

export async function fetchGoogleSignInConfig(): Promise<GoogleSignInConfig> {
  const response = await fetch(apiUrl("/api/v1/auth/google"), {
    headers: { accept: "application/json" },
  });
  if (!response.ok) return { enabled: false };
  const body = (await response.json()) as Partial<GoogleSignInConfig>;
  if (!body.enabled || !body.client_id || !body.redirect_uri) return { enabled: false };
  return { enabled: true, client_id: body.client_id, redirect_uri: body.redirect_uri };
}

/**
 * Opens Google's account picker and returns a phone session.
 * Returns null when the person closes the picker.
 */
export async function signInWithGoogle(input: {
  config: Extract<GoogleSignInConfig, { enabled: true }>;
  locale: Locale;
}): Promise<Session | null> {
  const appReturn = returnUrl();
  const verifier = base64urlBytes(Crypto.getRandomBytes(32));
  const challenge = base64urlFromBase64(
    await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
      encoding: Crypto.CryptoEncoding.BASE64,
    }),
  );
  // `<random>.<base64url(return url)>`: the random half is the CSRF token we
  // compare on the way back, the second half tells the server's callback
  // which app URL to hand the code to.
  const state = `${base64urlBytes(Crypto.getRandomBytes(16))}.${base64urlText(appReturn)}`;
  const params = new URLSearchParams({
    client_id: input.config.client_id,
    redirect_uri: input.config.redirect_uri,
    response_type: "code",
    scope: "openid email profile",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    prompt: "select_account",
  });

  const result = await WebBrowser.openAuthSessionAsync(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    appReturn,
  );
  if (result.type !== "success") return null;

  const error = queryParam(result.url, "error");
  if (error) {
    throw new Error(error === "access_denied" ? "cancelled" : "failed");
  }
  const code = queryParam(result.url, "code");
  const returnedState = queryParam(result.url, "state");
  if (!code || returnedState !== state) {
    throw new Error("failed");
  }

  const session = await loginWithGoogleCode({
    code,
    codeVerifier: verifier,
    locale: input.locale,
  });
  return session;
}
