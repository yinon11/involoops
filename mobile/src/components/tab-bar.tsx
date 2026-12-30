import type { ComponentProps } from "react";
import { Pressable, Text, View } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "@/components/icons";
import { ScanButton } from "@/components/scan-button";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { color, tabBar, text } from "@/theme";

/** expo-router vendors react-navigation, so take the shape from the Tabs prop. */
type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const ICONS: Record<string, IconName> = {
  index: "home",
  invoices: "invoice",
  customers: "customers",
  account: "user",
};

/**
 * Five equal slots: Home, Documents, [Scan], Customers, Account. The middle
 * slot is empty — the Scan button floats above it and opens the camera.
 * The design's 92px bar already accounts for a 34px home indicator, so only
 * a taller inset than that lifts the bar.
 */
export function InvoLoopsTabBar({ state, navigation }: TabBarProps) {
  const router = useRouter();
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "he");
  const insets = useSafeAreaInsets();
  const lift = Math.max(0, insets.bottom - 34);
  const onHome = state.routes[state.index]?.name === "index";

  const labels: Record<string, string> = {
    index: t.tabHome,
    invoices: t.tabDocuments,
    customers: t.tabCustomers,
    account: t.tabAccount,
  };

  const slots = ["index", "invoices", "__scan__", "customers", "account"] as const;

  return (
    <View pointerEvents="box-none" style={{ position: "absolute", start: 0, end: 0, bottom: 0 }}>
      <View
        style={{
          height: tabBar.height + lift,
          backgroundColor: color.surface,
          borderTopWidth: 1,
          borderTopColor: color.border,
          flexDirection: "row",
          paddingTop: 10,
          paddingHorizontal: 6,
        }}
      >
        {slots.map((slot) => {
          if (slot === "__scan__") return <View key={slot} style={{ flex: 1 }} />;
          const index = state.routes.findIndex((route) => route.name === slot);
          const route = state.routes[index];
          if (!route) return <View key={slot} style={{ flex: 1 }} />;
          const focused = state.index === index;
          return (
            <Pressable
              key={slot}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={labels[slot]}
              onPress={() => {
                if (focused) return;
                navigation.navigate(route.name, route.params);
              }}
              style={({ pressed }) => ({
                flex: 1,
                height: 48,
                alignItems: "center",
                justifyContent: "flex-start",
                gap: 4,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Icon
                name={ICONS[slot] ?? "home"}
                size={22}
                color={focused ? color.ink : color.muted}
                strokeWidth={focused ? 2 : 1.8}
              />
              <Text style={focused ? text.tabLabelActive : text.tabLabelInactive}>
                {labels[slot]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <ScanButton
        label={t.scan}
        pulse={onHome}
        bottom={tabBar.scanBottom + lift}
        labelBottom={20 + lift}
        onPress={() => router.push("/scan")}
      />
    </View>
  );
}
