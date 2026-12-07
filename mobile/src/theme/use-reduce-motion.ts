import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/**
 * True when the OS asks for less motion. Every looping animation in the app
 * (pulse, breathe, shimmer, pop) checks this and holds still instead.
 */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (!cancelled) setReduce(on);
    });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (on) => {
      setReduce(on);
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);

  return reduce;
}
