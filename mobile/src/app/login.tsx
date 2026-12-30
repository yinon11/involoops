import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { strings, type Locale } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { ApiProblem, login, type GoogleSignInConfig } from "@/utils/api";
import { fetchGoogleSignInConfig, signInWithGoogle } from "@/utils/google-auth";
import { GoogleSignInButton, OrDivider } from "@/components/google-sign-in-button";
import { Logo } from "@/components/logo";
import { TextField } from "@/components/text-field";
import { PrimaryButton } from "@/components/ui";
import { color, font, space, text } from "@/theme";

/** Hebrew unless the phone itself is set to English. */
function deviceLocale(): Locale {
  const tag = Intl.DateTimeFormat().resolvedOptions().locale ?? "";
  return tag.toLowerCase().startsWith("en") ? "en" : "he";
}

export default function LoginScreen() {
  const router = useRouter();
  const { setSession } = useSession();
  const locale = deviceLocale();
  const t = strings(locale);
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [needsMfa, setNeedsMfa] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"password" | "google" | null>(null);
  const [google, setGoogle] = useState<GoogleSignInConfig>({ enabled: false });

  useEffect(() => {
    let cancelled = false;
    void fetchGoogleSignInConfig()
      .then((config) => {
        if (!cancelled) setGoogle(config);
      })
      .catch(() => {
        if (!cancelled) setGoogle({ enabled: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function submitGoogle() {
    if (pending || !google.enabled) return;
    setPending("google");
    setError(null);
    try {
      const session = await signInWithGoogle({ config: google, locale });
      if (!session) return;
      setSession(session);
      router.replace("/");
    } catch (err) {
      if (err instanceof Error && err.message === "cancelled") return;
      if (err instanceof ApiProblem && err.status === 409) {
        setError(t.googleAccountExists);
        return;
      }
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setPending(null);
    }
  }

  async function submit() {
    if (pending) return;
    setPending("password");
    setError(null);
    try {
      const result = await login({
        email: email.trim(),
        password,
        mfaCode: needsMfa ? mfaCode : undefined,
      });
      if ("mfaRequired" in result) {
        setNeedsMfa(true);
        return;
      }
      setSession(result.session);
      router.replace("/");
    } catch (err) {
      setError(err instanceof ApiProblem ? err.message : t.error);
    } finally {
      setPending(null);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBar style="dark" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: insets.top + 56,
          paddingHorizontal: space.screen,
          paddingBottom: insets.bottom + 32,
          gap: space.gap,
          direction: locale === "he" ? "rtl" : "ltr",
        }}
      >
        <Logo size={44} />
        <Text style={[text.screenTitle, { marginTop: 8 }]}>{t.signIn}</Text>

        {google.enabled ? (
          <>
            <GoogleSignInButton
              label={pending === "google" ? t.connecting : t.continueWithGoogle}
              onPress={() => void submitGoogle()}
              disabled={pending !== null}
            />
            <OrDivider label={t.or} />
          </>
        ) : null}

        <TextField
          label={t.email}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <TextField label={t.password} secureTextEntry value={password} onChangeText={setPassword} />

        {needsMfa ? (
          <>
            <Text style={[text.caption, { lineHeight: 19 }]}>{t.mfaHint}</Text>
            <TextField label={t.mfa} keyboardType="number-pad" value={mfaCode} onChangeText={setMfaCode} />
          </>
        ) : null}

        {error ? (
          <Text selectable style={{ fontFamily: font.bodyMedium, fontSize: 13, color: color.danger }}>
            {error}
          </Text>
        ) : null}

        <PrimaryButton
          label={pending === "password" ? t.loading : t.signIn}
          onPress={() => void submit()}
          disabled={pending !== null}
          icon={undefined}
          style={{ marginTop: 4 }}
        />
      </ScrollView>
    </View>
  );
}
