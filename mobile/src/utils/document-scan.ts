import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

export interface Point {
  x: number;
  y: number;
}

/** A detected page, in image pixels, clockwise from the top-left corner. */
export interface Quad {
  topLeft: Point;
  topRight: Point;
  bottomRight: Point;
  bottomLeft: Point;
}

export interface ScannedPage {
  uri: string;
  /** Pixel size, when the scanner reports it. */
  width?: number;
  height?: number;
}

/**
 * A platform document scanner: live edge detection, perspective correction
 * and cropping done by the OS — Google ML Kit on Android, VisionKit on iOS.
 *
 * `src/utils/native-scanner.ts` implements this over
 * `react-native-document-scanner-plugin`. That package is native code, so it
 * is absent from Expo Go: there, the require below throws, `loadScanner()`
 * answers null, and the camera screen falls back to its own UI with a manual
 * shutter. In a development or store build it resolves and the OS scanner
 * takes over.
 */
export interface NativeScanner {
  /** Detects, crops and straightens. Null when the user backed out. */
  scan(options: { pageLimit: number }): Promise<ScannedPage[] | null>;
  /** Detects the page edges in an image already on disk. */
  detectInImage?(uri: string): Promise<Quad | null>;
}

let resolved = false;
let scanner: NativeScanner | null = null;

export function loadScanner(): NativeScanner | null {
  if (resolved) return scanner;
  resolved = true;
  // Deliberately a require, not an import: inside Expo Go the module throws
  // as it is evaluated, because the TurboModule behind it is not in the
  // runtime. Anything that answers "is there a scanner?" has to survive that.
  //
  // The file is `native-scanner.ts`, not `document-scan.native.ts`: Metro
  // reads a `.native.` segment as a platform extension and would serve it in
  // place of this module on a device.
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const module = require("./native-scanner") as { scanner?: NativeScanner };
    scanner = module.scanner ?? null;
  } catch {
    scanner = null;
  }
  return scanner;
}

export function hasNativeScanner(): boolean {
  return loadScanner() !== null;
}

/**
 * Crops a photo to a detected page. Without a native scanner there is no
 * quad to crop to, so the original is returned untouched rather than
 * guessing at a rectangle and cutting the invoice in half — the server's
 * extraction reads an uncropped photo fine.
 */
export async function cropToQuad(uri: string, quad: Quad | null): Promise<string> {
  if (!quad) return uri;
  const xs = [quad.topLeft.x, quad.topRight.x, quad.bottomRight.x, quad.bottomLeft.x];
  const ys = [quad.topLeft.y, quad.topRight.y, quad.bottomRight.y, quad.bottomLeft.y];
  const originX = Math.max(0, Math.min(...xs));
  const originY = Math.max(0, Math.min(...ys));
  const width = Math.max(1, Math.max(...xs) - originX);
  const height = Math.max(1, Math.max(...ys) - originY);

  const context = ImageManipulator.manipulate(uri);
  context.crop({ originX, originY, width, height });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
  return saved.uri;
}
