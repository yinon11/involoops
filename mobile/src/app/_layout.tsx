import { useEffect } from "react";
import { View } from "react-native";
import { Stack } from "expo-router/stack";
import { useFonts } from "expo-font";
import * as Notifications from "expo-notifications";
import {
  BricolageGrotesque_500Medium,
  BricolageGrotesque_700Bold,
} from "@expo-google-fonts/bricolage-grotesque";
import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_600SemiBold,
} from "@expo-google-fonts/instrument-sans";
import { SessionProvider } from "@/hooks/use-session";
import { color } from "@/theme";

// A reminder that fires while the app is open should still be seen.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export default function RootLayout() {
  /**
   * Display = Bricolage Grotesque, Body = Instrument Sans. The short names
   * are what `src/theme/type.ts` refers to, so screens never name a file.
   */
  const [fontsLoaded, fontError] = useFonts({
    Display: BricolageGrotesque_700Bold,
    DisplayMedium: BricolageGrotesque_500Medium,
    Body: InstrumentSans_400Regular,
    BodyMedium: InstrumentSans_500Medium,
    BodySemi: InstrumentSans_600SemiBold,
  });

  useEffect(() => {
    if (fontError) console.warn("[fonts] falling back to system fonts", fontError);
  }, [fontError]);

  // Hold the first frame until the fonts are in: a flash of system text
  // reflows every number on the dashboard.
  if (!fontsLoaded && !fontError) {
    return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  }

  return (
    <SessionProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: color.bg },
        }}
      >
        <Stack.Screen name="login" />
        <Stack.Screen name="(app)" />
      </Stack>
    </SessionProvider>
  );
}
