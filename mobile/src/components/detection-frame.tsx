import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import Svg, { G, Path, Polygon } from "react-native-svg";
import { color, useReduceMotion } from "@/theme";
import type { Quad } from "@/utils/document-scan";

const AnimatedPolygon = Animated.createAnimatedComponent(Polygon);

/** Page-shaped quad centred in the viewfinder, used while nothing is detected. */
export function guideQuad(width: number, height: number): Quad {
  const inset = width * 0.12;
  const pageWidth = width - inset * 2;
  // A4 is 1:1.414; leave room for the top bar and the control panel.
  const pageHeight = Math.min(pageWidth * 1.414, height * 0.56);
  const top = (height - pageHeight) / 2 - height * 0.06;
  return {
    topLeft: { x: inset, y: top },
    topRight: { x: inset + pageWidth, y: top },
    bottomRight: { x: inset + pageWidth, y: top + pageHeight },
    bottomLeft: { x: inset, y: top + pageHeight },
  };
}

function points(quad: Quad): string {
  return [quad.topLeft, quad.topRight, quad.bottomRight, quad.bottomLeft]
    .map((point) => `${point.x},${point.y}`)
    .join(" ");
}

/** 28px L-shaped legs at each corner, 6px thick with round ends. */
function brackets(quad: Quad): string[] {
  const leg = 28;
  const toward = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    const step = Math.min(leg, length / 2);
    return { x: from.x + (dx / length) * step, y: from.y + (dy / length) * step };
  };
  const corner = (
    at: { x: number; y: number },
    a: { x: number; y: number },
    b: { x: number; y: number },
  ) => {
    const from = toward(at, a);
    const to = toward(at, b);
    return `M${from.x} ${from.y} L${at.x} ${at.y} L${to.x} ${to.y}`;
  };
  return [
    corner(quad.topLeft, quad.topRight, quad.bottomLeft),
    corner(quad.topRight, quad.topLeft, quad.bottomRight),
    corner(quad.bottomRight, quad.topRight, quad.bottomLeft),
    corner(quad.bottomLeft, quad.bottomRight, quad.topLeft),
  ];
}

/**
 * The accent outline around the page: 2px edge, thick corner brackets and a
 * fill that breathes between 10% and 26% opacity on a 1.6s loop.
 */
export function DetectionFrame({
  quad,
  width,
  height,
  live,
}: {
  quad: Quad;
  width: number;
  height: number;
  /** True once a real detector is locked on; a guide frame breathes slower. */
  live: boolean;
}) {
  const reduceMotion = useReduceMotion();
  const breathe = useRef(new Animated.Value(0.1)).current;

  useEffect(() => {
    if (reduceMotion) {
      breathe.setValue(0.14);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, {
          toValue: 0.26,
          duration: 800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(breathe, {
          toValue: 0.1,
          duration: 800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [breathe, reduceMotion]);

  return (
    <View pointerEvents="none" style={{ position: "absolute", width, height }}>
      <Svg width={width} height={height}>
        <AnimatedPolygon points={points(quad)} fill={color.accent} opacity={breathe} />
        <Polygon
          points={points(quad)}
          fill="none"
          stroke={color.accent}
          strokeWidth={2}
          strokeLinejoin="round"
          opacity={live ? 1 : 0.8}
        />
        <G
          fill="none"
          stroke={color.accent}
          strokeWidth={6}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {brackets(quad).map((d, index) => (
            <Path key={index} d={d} />
          ))}
        </G>
      </Svg>
    </View>
  );
}
