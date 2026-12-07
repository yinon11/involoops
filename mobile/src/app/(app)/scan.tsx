import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { CameraView, useCameraPermissions, type FlashMode } from "expo-camera";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import Svg, { Circle } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons";
import { DetectionFrame, guideQuad } from "@/components/detection-frame";
import { PrimaryButton, SegmentedControl } from "@/components/ui";
import { fill, strings } from "@/constants/copy";
import { useSession } from "@/hooks/use-session";
import { beginCapture } from "@/utils/capture-flow";
import { imagesToPdf, namePdf, pdfFileName, savePdfToDevice, sharePdf } from "@/utils/pdf";
import { ScanResultSheet, type ScanAction } from "@/components/scan-result-sheet";
import { hasNativeScanner, loadScanner } from "@/utils/document-scan";
import { cameraColor, color, font, radius, useReduceMotion } from "@/theme";

type Mode = "single" | "batch" | "long";

const PANEL_HEIGHT = 190;

export default function ScanScreen() {
  const router = useRouter();
  const { session } = useSession();
  const locale = session?.user.locale ?? "en";
  const t = strings(locale);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReduceMotion();

  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [flash, setFlash] = useState<FlashMode>("auto");
  const [mode, setMode] = useState<Mode>("single");
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  /**
   * The page just scanned, waiting on what the user wants done with it.
   * A file picked from Files may already be a PDF, which must not be
   * re-rendered through the printer.
   */
  const [scanned, setScanned] = useState<{ uri: string; isPdf: boolean } | null>(null);
  const [working, setWorking] = useState(false);

  /**
   * In a development or store build the OS scanner does the work: it tracks
   * the page, fires when it is steady, and hands back a flat cropped image.
   * Expo Go has no native side, so the screen below runs instead — the same
   * frame, drawn as a guide, with a manual shutter.
   */
  const scanner = loadScanner();
  const detected = hasNativeScanner();
  const quad = guideQuad(width, height - PANEL_HEIGHT - insets.bottom);

  const handOff = useCallback(async () => {
    if (!scanner) return;
    try {
      // One page per invoice: Review and Save work on a single document,
      // so a multi-page scan would have nowhere to put the extra sheets.
      const pages = await scanner.scan({ pageLimit: 1 });
      if (!pages?.[0]) {
        router.back();
        return;
      }
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setScanned({ uri: pages[0].uri, isPdf: false });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : t.error);
    }
  }, [router, scanner, t.error]);

  /**
   * Everything leaves this screen as a PDF: it is what the books keep, what
   * a person expects to find in their files, and what WhatsApp will show a
   * preview for. The image only survives as Review's placeholder.
   */
  async function resolveScan(action: ScanAction) {
    if (!scanned || working) return;
    setWorking(true);
    setNotice(null);
    try {
      const fileName = pdfFileName();
      const pdf = scanned.isPdf
        ? scanned.uri
        : await namePdf(await imagesToPdf([scanned.uri]), fileName);

      if (action === "invoice") {
        beginCapture({
          uploadUri: pdf,
          previewUri: scanned.isPdf ? undefined : scanned.uri,
          fileName,
        });
        setScanned(null);
        router.replace("/review");
        return;
      }

      const outcome =
        action === "save" ? await savePdfToDevice(pdf, fileName) : await sharePdf(pdf);
      if (outcome === "cancelled") return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setScanned(null);
      router.back();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : t.pdfFailed);
    } finally {
      setWorking(false);
    }
  }

  useEffect(() => {
    void handOff();
  }, [handOff]);

  const blink = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduceMotion) {
      blink.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(blink, { toValue: 0.3, duration: 500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(blink, { toValue: 1, duration: 500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [blink, reduceMotion]);

  if (scanner) {
    return (
      <View style={{ flex: 1, backgroundColor: cameraColor.viewfinder }}>
        <StatusBar style="light" />
        {notice ? (
          <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16 }}>
            <Text
              selectable
              style={{ fontFamily: font.bodyMedium, fontSize: 15, color: color.surface, lineHeight: 22 }}
            >
              {notice}
            </Text>
            <PrimaryButton tone="accent" label={t.retry} onPress={() => void handOff()} />
            <PrimaryButton tone="deep" label={t.backToDashboard} onPress={() => router.back()} />
          </View>
        ) : null}
      </View>
    );
  }

  if (!permission?.granted) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: cameraColor.viewfinder,
          padding: 24,
          justifyContent: "center",
          gap: 16,
        }}
      >
        <StatusBar style="light" />
        <Text style={{ fontFamily: font.bodySemi, fontSize: 20, color: color.surface, lineHeight: 28 }}>
          {t.needCamera}
        </Text>
        <PrimaryButton
          tone="accent"
          label={t.allowCamera}
          onPress={() => void requestPermission()}
        />
        <PrimaryButton
          tone="deep"
          label={t.backToDashboard}
          icon={undefined}
          onPress={() => router.back()}
        />
      </View>
    );
  }

  function send(uri: string, isPdf = false) {
    setScanned({ uri, isPdf });
  }

  async function shoot() {
    if (busy) return;
    setBusy(true);
    try {
      const photo = await camera.current?.takePictureAsync({ quality: 0.85 });
      if (!photo?.uri) return;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      if (mode === "batch") {
        setBatch((current) => [...current, photo.uri]);
        return;
      }
      send(photo.uri);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : t.error);
    } finally {
      setBusy(false);
    }
  }

  async function importFile() {
    if (busy) return;
    setBusy(true);
    try {
      // A native scanner would also run edge detection over an imported file.
      if (scanner) {
        const pages = await scanner.scan({ pageLimit: 1 });
        if (pages?.[0]) {
          send(pages[0].uri);
          return;
        }
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.9,
        allowsMultipleSelection: false,
      });
      if (!picked.canceled && picked.assets[0]) {
        const asset = picked.assets[0];
        send(asset.uri);
        return;
      }
      const document = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/*"],
        copyToCacheDirectory: false,
        multiple: false,
      });
      if (!document.canceled && document.assets[0]) {
        const asset = document.assets[0];
        send(asset.uri, (asset.mimeType ?? asset.name ?? "").toLowerCase().includes("pdf"));
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : t.error);
    } finally {
      setBusy(false);
    }
  }

  const flashLabel = fill(
    t.flashLabel,
    { mode: flash === "auto" ? t.flashAuto : flash === "on" ? t.flashOn : t.flashOff },
    locale,
  );

  return (
    <View style={{ flex: 1, backgroundColor: cameraColor.viewfinder }}>
      <StatusBar style="light" />
      <CameraView
        ref={camera}
        style={{ position: "absolute", top: 0, start: 0, end: 0, bottom: 0 }}
        facing="back"
        flash={flash}
        animateShutter={false}
      />

      <DetectionFrame quad={quad} width={width} height={height - PANEL_HEIGHT - insets.bottom} live={detected} />

      <View
        style={{
          position: "absolute",
          top: insets.top + 16,
          start: 16,
          end: 16,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.closeCamera}
          onPress={() => router.back()}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: radius.pill,
            backgroundColor: cameraColor.scrim,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Icon name="close" size={20} color={color.surface} strokeWidth={2} />
        </Pressable>

        <View
          accessibilityRole="text"
          style={{
            height: 36,
            paddingHorizontal: 14,
            borderRadius: radius.pill,
            backgroundColor: cameraColor.scrimStrong,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Animated.View
            style={{
              width: 8,
              height: 8,
              borderRadius: radius.pill,
              backgroundColor: color.accent,
              opacity: detected ? blink : 0.4,
            }}
          />
          <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: color.surface }}>
            {detected ? t.invoiceDetected : t.lookingForInvoice}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={flashLabel}
          onPress={() => setFlash((current) => (current === "auto" ? "on" : current === "on" ? "off" : "auto"))}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: radius.pill,
            backgroundColor: cameraColor.scrim,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Icon
            name="flash"
            size={20}
            color={flash === "off" ? cameraColor.text : color.surface}
            strokeWidth={1.8}
          />
        </Pressable>
      </View>

      {detected ? (
        <View
          style={{
            position: "absolute",
            top: quad.bottomLeft.y + 24,
            start: 0,
            end: 0,
            alignItems: "center",
          }}
        >
          <View
            style={{
              height: 34,
              paddingHorizontal: 16,
              borderRadius: radius.pill,
              backgroundColor: color.accent,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Icon name="check" size={16} color={color.ink} strokeWidth={2.2} />
            <Text style={{ fontFamily: font.display, fontSize: 13, color: color.ink }}>
              {t.holdSteady}
            </Text>
          </View>
        </View>
      ) : null}

      {notice ? (
        <View style={{ position: "absolute", bottom: PANEL_HEIGHT + insets.bottom + 16, start: 24, end: 24 }}>
          <Text
            selectable
            style={{
              fontFamily: font.bodyMedium,
              fontSize: 13,
              color: color.surface,
              backgroundColor: cameraColor.scrimStrong,
              borderRadius: radius.tileTight,
              padding: 10,
              textAlign: "center",
            }}
          >
            {notice}
          </Text>
        </View>
      ) : null}

      <ScanResultSheet
        open={scanned !== null}
        busy={working}
        notice={notice}
        onPick={(action) => void resolveScan(action)}
        onDismiss={() => {
          setScanned(null);
          setNotice(null);
        }}
      />

      <View
        style={{
          position: "absolute",
          start: 0,
          end: 0,
          bottom: 0,
          height: PANEL_HEIGHT + insets.bottom,
          backgroundColor: cameraColor.panel,
          paddingTop: 16,
          paddingHorizontal: 28,
          paddingBottom: insets.bottom,
          alignItems: "center",
          gap: 14,
        }}
      >
        <SegmentedControl
          tone="dark"
          height={32}
          fontSize={13}
          accessibilityLabel={t.captureMode}
          value={mode}
          onChange={(next) => {
            if (next === "long") {
              setNotice(t.longReceiptSoon);
              return;
            }
            setNotice(null);
            setMode(next);
          }}
          segments={[
            { value: "single", label: t.modeSingle },
            { value: "batch", label: t.modeBatch },
            { value: "long", label: t.modeLong },
          ]}
        />

        <View
          style={{
            width: "100%",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.importFile}
            onPress={() => void importFile()}
            style={({ pressed }) => ({
              width: 52,
              height: 52,
              borderRadius: radius.tile,
              borderCurve: "continuous",
              backgroundColor: cameraColor.controlFill,
              borderWidth: 1,
              borderColor: cameraColor.controlBorder,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Icon name="gallery" size={22} color={color.surface} strokeWidth={1.8} />
          </Pressable>

          <Shutter busy={busy} progress={0} onPress={() => void shoot()} label={t.takePhoto} />

          {mode === "batch" && batch.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={fill(t.batchDone, { count: batch.length }, locale)}
              onPress={() => {
                const first = batch[0];
                setBatch([]);
                if (first) send(first);
              }}
              style={({ pressed }) => ({
                minWidth: 52,
                height: 44,
                paddingHorizontal: 12,
                borderRadius: radius.pill,
                backgroundColor: color.accent,
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: color.ink }}>
                {fill(t.batchDone, { count: batch.length }, locale)}
              </Text>
            </Pressable>
          ) : (
            <View style={{ width: 52, alignItems: "center", gap: 2 }}>
              <Text
                style={{
                  fontFamily: font.display,
                  fontSize: 18,
                  color: detected ? color.surface : cameraColor.text,
                }}
              >
                {t.autoWord}
              </Text>
              <Text style={{ fontFamily: font.body, fontSize: 11, color: cameraColor.text }}>
                {t.captureWord}
              </Text>
            </View>
          )}
        </View>

        <Text style={{ fontFamily: font.body, fontSize: 12, color: cameraColor.text }}>
          {mode === "batch" && batch.length > 0
            ? fill(t.batchCounter, { count: batch.length }, locale)
            : t.cropPromise}
        </Text>
      </View>
    </View>
  );
}

/** 88px shutter: a white disc inside an accent progress ring. */
function Shutter({
  busy,
  progress,
  onPress,
  label,
}: {
  busy: boolean;
  progress: number;
  onPress: () => void;
  label: string;
}) {
  const size = 88;
  const stroke = 5;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => ({
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
        opacity: busy ? 0.6 : 1,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={cameraColor.shutterTrack} strokeWidth={stroke} />
        {progress > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color.accent}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${circumference * Math.min(progress, 1)} ${circumference}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      <View style={{ width: 66, height: 66, borderRadius: radius.pill, backgroundColor: color.surface }} />
    </Pressable>
  );
}
