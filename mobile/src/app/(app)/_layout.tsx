import { ActivityIndicator, View } from "react-native";
import { Redirect } from "expo-router";
import { Stack } from "expo-router/stack";
import { useSession } from "@/hooks/use-session";
import { color } from "@/theme";

export default function AppLayout() {
  const { ready, session } = useSession();

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.bg }}>
        <ActivityIndicator color={color.deep} />
      </View>
    );
  }
  if (!session) return <Redirect href="/login" />;

  // Hebrew mirrors the whole app. Every screen uses start/end, so the one
  // `direction` here is the whole RTL switch.
  const direction = session.user.locale === "he" ? "rtl" : "ltr";

  return (
    <View style={{ flex: 1, direction, backgroundColor: color.bg }}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: color.bg },
        }}
      >
        <Stack.Screen name="(tabs)" />
        {/* The capture flow is full screen: no tab bar, no header. */}
        <Stack.Screen name="scan" options={{ animation: "fade" }} />
        <Stack.Screen name="review" />
        <Stack.Screen name="saved" options={{ animation: "fade", gestureEnabled: false }} />
        <Stack.Screen name="invoice/new" options={{ presentation: "modal" }} />
        <Stack.Screen name="expense/[id]" />
        <Stack.Screen name="document/[id]" />
        <Stack.Screen name="insights" />
        <Stack.Screen
          name="new-document"
          options={{
            presentation: "transparentModal",
            animation: "fade",
            contentStyle: { backgroundColor: "transparent" },
          }}
        />
        <Stack.Screen name="duplicates" />
        <Stack.Screen name="switch-business" />
        <Stack.Screen name="business-details" />
        <Stack.Screen name="templates" />
        <Stack.Screen name="tax-authority" />
        <Stack.Screen name="invoice-inbox" />
        <Stack.Screen name="accountant" />
        <Stack.Screen name="language" />
      </Stack>
    </View>
  );
}
