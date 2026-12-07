import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";
import { Icon } from "@/components/icons";
import { color, font, radius, shadow, tabBar } from "@/theme";
import { useReduceMotion } from "@/theme";

/**
 * The raised accent circle in the middle of the tab bar, with the "Scan"
 * label under it. On Home a ring pulses out from behind it: scale 1 → 1.45,
 * opacity .55 → 0, 1.8s, forever — unless the OS asks for reduced motion.
 */
export function ScanButton({
  onPress,
  label,
  pulse,
  bottom,
  labelBottom,
}: {
  onPress: () => void;
  label: string;
  pulse: boolean;
  bottom: number;
  labelBottom: number;
}) {
  const reduceMotion = useReduceMotion();
  const wave = useRef(new Animated.Value(0)).current;
  const animate = pulse && !reduceMotion;

  useEffect(() => {
    if (!animate) {
      wave.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(wave, {
        toValue: 1,
        duration: 1800,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => {
      loop.stop();
      wave.setValue(0);
    };
  }, [animate, wave]);

  return (
    <>
      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          bottom,
          start: "50%",
          width: tabBar.scanSize,
          height: tabBar.scanSize,
          marginStart: -tabBar.scanSize / 2,
        }}
      >
        {animate ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              width: tabBar.scanSize,
              height: tabBar.scanSize,
              borderRadius: radius.pill,
              backgroundColor: color.accent,
              opacity: wave.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
              transform: [
                { scale: wave.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) },
              ],
            }}
          />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={onPress}
          style={({ pressed }) => [
            {
              width: tabBar.scanSize,
              height: tabBar.scanSize,
              borderRadius: radius.pill,
              backgroundColor: color.accent,
              borderWidth: tabBar.scanRing,
              borderColor: color.bg,
              alignItems: "center",
              justifyContent: "center",
              transform: [{ scale: pressed ? 0.96 : 1 }],
            },
            shadow.scan,
          ]}
        >
          <Icon name="scan" size={32} color={color.ink} strokeWidth={2} />
        </Pressable>
      </View>
      <Text
        pointerEvents="none"
        style={{
          position: "absolute",
          start: 0,
          end: 0,
          bottom: labelBottom,
          textAlign: "center",
          fontFamily: font.display,
          fontSize: 11,
          color: color.ink,
        }}
      >
        {label}
      </Text>
    </>
  );
}
