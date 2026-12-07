import { dropOutboxItem, keepPhoto, uploadExpenseFile } from "@/utils/expenses";

export type CapturePhase = "uploading" | "reading" | "done" | "error";

/**
 * One photo on its way to the server.
 *
 * The upload and the extraction start the moment the shutter fires, so
 * Review opens on the local image with skeletons and fills in as soon as
 * the server answers — nobody waits on a blank screen.
 */
export interface PendingCapture {
  localUri: string;
  startedAt: number;
  phase: CapturePhase;
  /** Resolves with the created invoice id. */
  result: Promise<string>;
  invoiceId: string | null;
  error: string | null;
  /** Seconds the server took to read it, for "Read in 2.1 seconds". */
  readSeconds: number | null;
}

let pending: PendingCapture | null = null;

/**
 * Starts the upload in the background and returns the handle Review reads.
 *
 * `uploadUri` is what the server gets — a PDF, since that is what the books
 * keep. `previewUri` is what Review draws while it waits, which has to stay
 * the image: no image view renders a PDF.
 */
export function beginCapture(input: {
  uploadUri: string;
  previewUri?: string;
  fileName?: string;
  size?: number;
}): PendingCapture {
  const { uploadUri, previewUri, fileName = "invoice.pdf", size } = input;
  const capture: PendingCapture = {
    localUri: previewUri ?? uploadUri,
    startedAt: Date.now(),
    phase: "uploading",
    invoiceId: null,
    error: null,
    readSeconds: null,
    result: Promise.resolve(""),
  };

  capture.result = (async () => {
    const kept = await keepPhoto(uploadUri, fileName, size);
    try {
      const invoiceId = await uploadExpenseFile(kept, (phase) => {
        capture.phase = phase;
      });
      await dropOutboxItem(kept.id);
      capture.invoiceId = invoiceId;
      capture.phase = "done";
      capture.readSeconds = (Date.now() - capture.startedAt) / 1000;
      return invoiceId;
    } catch (err) {
      capture.phase = "error";
      capture.error = err instanceof Error ? err.message : String(err);
      // The kept copy stays in the outbox so Home can offer a retry.
      throw err;
    }
  })();
  // Nothing may be attached yet when this rejects; Review always attaches.
  capture.result.catch(() => undefined);

  pending = capture;
  return capture;
}

export function currentCapture(): PendingCapture | null {
  return pending;
}

export function clearCapture(): void {
  pending = null;
}
