/**
 * Worker-thread entry for parsing an uploaded customer file. Bundled on
 * its own by `scripts/build-import-worker.mjs` (no Next.js, no database,
 * no secrets: the worker is started with an empty environment) and run by
 * `parse-in-worker.ts` under a memory cap and a timeout.
 *
 * Receives one message `{ kind, bytes, sheet }`, replies once with
 * `{ ok: true, result }` or `{ ok: false, code }`, and exits.
 */

import { parentPort } from "node:worker_threads";
import { ImportFileError, readImportFile, type ImportFileKind } from "./read-file.ts";

export interface ParseRequest {
  kind: ImportFileKind;
  bytes: Uint8Array;
  sheet: string | null;
}

if (parentPort) {
  const port = parentPort;
  port.once("message", async (req: ParseRequest) => {
    try {
      const result = await readImportFile(req.kind, req.bytes, req.sheet);
      port.postMessage({ ok: true, result });
    } catch (err) {
      // Only the code crosses back: never the file's content.
      const code = err instanceof ImportFileError ? err.code : "invalid_file";
      port.postMessage({ ok: false, code });
    }
  });
}
