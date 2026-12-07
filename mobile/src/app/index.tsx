import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useSession } from "@/hooks/use-session";
import { color } from "@/theme";

export default function Index() {
  const { ready, session } = useSession();
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.bg }}>
        <ActivityIndicator color={color.deep} />
      </View>
    );
  }
  if (!session) return <Redirect href="/login" />;
  return <Redirect href="/(app)/(tabs)" />;
}
