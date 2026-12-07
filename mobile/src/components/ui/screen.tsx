import type { ReactNode } from "react";
import { RefreshControl, ScrollView, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, space, tabBar } from "@/theme";

/**
 * A tab screen: app background, safe-area top, and enough bottom padding to
 * clear the tab bar and the Scan button that overhangs it.
 */
export function Screen({
  children,
  refreshing,
  onRefresh,
  gap = space.gapWide,
  padding = space.screen,
  withTabBar = true,
  style,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  gap?: number;
  padding?: number;
  withTabBar?: boolean;
  style?: ViewStyle;
}) {
  const { top, bottom } = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <ScrollView
        contentContainerStyle={[
          {
            paddingTop: top + 18,
            paddingHorizontal: padding,
            paddingBottom: withTabBar ? tabBar.height + bottom + 24 : bottom + 24,
            gap,
          },
          style,
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={Boolean(refreshing)}
              onRefresh={onRefresh}
              tintColor={color.deep}
              colors={[color.deep]}
            />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
    </View>
  );
}
