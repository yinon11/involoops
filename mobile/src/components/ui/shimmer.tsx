import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, View, type ViewStyle } from "react-native";
import { color, radius, useReduceMotion } from "@/theme";

/**
 * The loading pulse: opacity .35 → 1 → .35 over 1.4s. Holds still when the
 * OS asks for reduced motion.
 */
export function Shimmer({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const reduceMotion = useReduceMotion();
  const pulse = useRef(new Animated.Value(reduceMotion ? 1 : 0.35)).current;

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(0.6);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.35, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  return <Animated.View style={[{ opacity: pulse }, style]}>{children}</Animated.View>;
}

/** A grey block standing in for text that has not arrived yet. */
export function SkeletonBar({
  width,
  height = 12,
  strong = false,
  style,
}: {
  width?: number | `${number}%`;
  height?: number;
  strong?: boolean;
  style?: ViewStyle;
}) {
  return (
    <View
      style={[
        {
          width,
          height,
          borderRadius: Math.min(height / 2, radius.tileTight),
          backgroundColor: strong ? color.skeletonStrong : color.skeleton,
        },
        style,
      ]}
    />
  );
}

/** The 36×44 page thumbnail with three shimmering text lines. */
export function PageSkeletonTile() {
  return (
    <View
      style={{
        width: 36,
        height: 44,
        borderRadius: 6,
        backgroundColor: color.bg,
        borderWidth: 1,
        borderColor: color.border,
        paddingVertical: 7,
        paddingHorizontal: 6,
        gap: 3,
      }}
    >
      <Shimmer>
        <SkeletonBar width="70%" height={3} strong />
      </Shimmer>
      <Shimmer>
        <SkeletonBar width="100%" height={3} />
      </Shimmer>
      <Shimmer>
        <SkeletonBar width="85%" height={3} />
      </Shimmer>
    </View>
  );
}
