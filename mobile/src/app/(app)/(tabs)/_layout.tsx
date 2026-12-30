import { Tabs } from "expo-router";
import { InvoLoopsTabBar } from "@/components/tab-bar";
import { color } from "@/theme";

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <InvoLoopsTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: color.bg },
      }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="invoices" />
      <Tabs.Screen name="customers" />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}
