import { useEffect, useMemo, useRef, useState } from "react";
import {
  Image as RNImage,
  Modal,
  PanResponder,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import Svg, { Circle, Polygon } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PrimaryButton, SecondaryButton } from "@/components/ui";
import { strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { cropToQuad, type Point, type Quad } from "@/utils/document-scan";
import { cameraColor, color, font, radius, space } from "@/theme";

type CornerKey = "topLeft" | "topRight" | "bottomRight" | "bottomLeft";
const CORNERS: CornerKey[] = ["topLeft", "topRight", "bottomRight", "bottomLeft"];

/**
 * Manual corner adjust.
 *
 * The four handles are dragged onto the page corners and the crop keeps
 * everything inside them. Straightening a tilted page needs a perspective
 * warp, which no bundled module can do — that arrives with the native
 * scanner (see `src/utils/document-scan.ts`).
 */
export function CropSheet({
  open,
  uri,
  onCancel,
  onCropped,
}: {
  open: boolean;
  uri: string | null;
  onCancel: () => void;
  onCropped: (nextUri: string) => void;
}) {
  const { session } = useSession();
  const t = strings(session?.user.locale ?? "en");
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const frame = useMemo(() => {
    const maxWidth = screenWidth - space.screen * 2;
    const maxHeight = screenHeight - insets.top - insets.bottom - 220;
    if (!natural) return { width: maxWidth, height: maxHeight };
    const scale = Math.min(maxWidth / natural.width, maxHeight / natural.height);
    return { width: natural.width * scale, height: natural.height * scale };
  }, [natural, screenWidth, screenHeight, insets.top, insets.bottom]);

  const [quad, setQuad] = useState<Quad | null>(null);

  useEffect(() => {
    if (!open || !uri) return;
    setNatural(null);
    RNImage.getSize(
      uri,
      (width, height) => setNatural({ width, height }),
      () => setNatural({ width: 3, height: 4 }),
    );
  }, [open, uri]);

  useEffect(() => {
    if (!open) return;
    const inset = 0.06;
    setQuad({
      topLeft: { x: frame.width * inset, y: frame.height * inset },
      topRight: { x: frame.width * (1 - inset), y: frame.height * inset },
      bottomRight: { x: frame.width * (1 - inset), y: frame.height * (1 - inset) },
      bottomLeft: { x: frame.width * inset, y: frame.height * (1 - inset) },
    });
  }, [open, frame.width, frame.height]);

  async function apply() {
    if (!uri || !quad || !natural || busy) return;
    setBusy(true);
    try {
      const scaleX = natural.width / frame.width;
      const scaleY = natural.height / frame.height;
      const scaled = Object.fromEntries(
        CORNERS.map((key) => [
          key,
          { x: quad[key].x * scaleX, y: quad[key].y * scaleY } satisfies Point,
        ]),
      ) as unknown as Quad;
      onCropped(await cropToQuad(uri, scaled));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: cameraColor.panel, paddingTop: insets.top + 12 }}>
        <Text
          style={{
            fontFamily: font.bodySemi,
            fontSize: 16,
            color: color.surface,
            textAlign: "center",
          }}
        >
          {t.crop}
        </Text>

        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: frame.width, height: frame.height }}>
            {uri ? (
              <Image
                source={{ uri }}
                style={{ width: "100%", height: "100%", borderRadius: 4 }}
                contentFit="contain"
              />
            ) : null}
            {quad ? (
              <>
                <Svg
                  width={frame.width}
                  height={frame.height}
                  style={{ position: "absolute" }}
                  pointerEvents="none"
                >
                  <Polygon
                    points={CORNERS.map((key) => `${quad[key].x},${quad[key].y}`).join(" ")}
                    fill={color.accent}
                    fillOpacity={0.18}
                    stroke={color.accent}
                    strokeWidth={2}
                  />
                  {CORNERS.map((key) => (
                    <Circle
                      key={key}
                      cx={quad[key].x}
                      cy={quad[key].y}
                      r={10}
                      fill={color.accent}
                      stroke={color.ink}
                      strokeWidth={2}
                    />
                  ))}
                </Svg>
                {CORNERS.map((key) => (
                  <Handle
                    key={key}
                    point={quad[key]}
                    bounds={frame}
                    label={`${t.crop} ${key}`}
                    onMove={(next) => setQuad((current) => (current ? { ...current, [key]: next } : current))}
                  />
                ))}
              </>
            ) : null}
          </View>
        </View>

        <View
          style={{
            flexDirection: "row",
            gap: 10,
            padding: space.screenTight,
            paddingBottom: Math.max(insets.bottom, 16) + 10,
          }}
        >
          <SecondaryButton label={t.cancel} onPress={onCancel} style={{ flex: 1 }} />
          <PrimaryButton
            tone="accent"
            label={busy ? t.loading : t.done}
            icon="check"
            disabled={busy}
            onPress={() => void apply()}
            style={{ flex: 1.2 }}
          />
        </View>
      </View>
    </Modal>
  );
}

/** A 44×44 drag target centred on one corner. */
function Handle({
  point,
  bounds,
  label,
  onMove,
}: {
  point: Point;
  bounds: { width: number; height: number };
  label: string;
  onMove: (next: Point) => void;
}) {
  const start = useRef(point);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          start.current = point;
        },
        onPanResponderMove: (_event, gesture) => {
          onMove({
            x: Math.max(0, Math.min(bounds.width, start.current.x + gesture.dx)),
            y: Math.max(0, Math.min(bounds.height, start.current.y + gesture.dy)),
          });
        },
      }),
    [bounds.height, bounds.width, onMove, point],
  );

  return (
    <View
      {...responder.panHandlers}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      style={{
        position: "absolute",
        // Image space, not layout space: the photo never mirrors in RTL.
        left: point.x - 22,
        top: point.y - 22,
        width: 44,
        height: 44,
        borderRadius: radius.pill,
      }}
    />
  );
}
