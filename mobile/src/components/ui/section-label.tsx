import { Text, type TextStyle } from "react-native";
import { text } from "@/theme";

/** TODAY / YESTERDAY / BUSINESS — the small uppercase group heading. */
export function SectionLabel({ children, style }: { children: string; style?: TextStyle }) {
  return <Text style={[text.sectionLabel, style]}>{children}</Text>;
}
