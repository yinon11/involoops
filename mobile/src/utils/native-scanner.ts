import DocumentScanner, {
  ResponseType,
  ScanDocumentResponseStatus,
} from "react-native-document-scanner-plugin";
import type { NativeScanner } from "@/utils/document-scan";

/**
 * The OS document scanner, reached through
 * `react-native-document-scanner-plugin`: Google ML Kit on Android,
 * VisionKit on iOS. Both track the page live, fire when it is steady,
 * correct the perspective and hand back a flat, cropped image.
 *
 * Importing this module throws inside Expo Go, where the native side does
 * not exist. That is the intended signal — `loadScanner()` requires it in a
 * try and treats the throw as "no scanner here".
 */
export const scanner: NativeScanner = {
  async scan({ pageLimit }) {
    const result = await DocumentScanner.scanDocument({
      // The server re-reads the image anyway; 90 keeps the file small
      // enough to upload on a phone connection without visible artefacts.
      croppedImageQuality: 90,
      maxNumDocuments: pageLimit,
      responseType: ResponseType.ImageFilePath,
    });
    if (result.status !== ScanDocumentResponseStatus.Success) return null;
    const pages = result.scannedImages ?? [];
    return pages.length > 0 ? pages.map((uri) => ({ uri })) : null;
  },
};
