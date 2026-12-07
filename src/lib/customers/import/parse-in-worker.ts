import "server-only";

/**
 * Run the import file parser in a separate worker thread.
 *
 * The parser reads untrusted XLSX / CSV. Its known worst cases are bounded
 * (see xlsx-reader.ts and csv.ts), but a bug nobody has found yet would
 * otherwise freeze this process's event loop or exhaust its heap, taking
 * every tenant's requests down with it. In a worker it is contained:
 *
 *   - a fresh worker per file, with its own heap capped by `resourceLimits`;
 *   - killed after PARSE_TIMEOUT_MS;
 *   - started with an empty environment, so it can't read secrets;
 *   - at most MAX_CONCURRENT_PARSES at once, the rest queue.
 *
 * Any of those tripping becomes `ImportFileError("too_complex")`.
 *
 * The worker is a single self-contained bundle built by
 * `scripts/build-import-worker.mjs`. `npm run build` builds it for
 * production; elsewhere (dev, verify scripts, CI) it's rebuilt once per
 * process on first use, so it never runs stale code.
 */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Worker as WorkerType } from "node:worker_threads";
import { ImportFileError, type ImportFileErrorCode, type ImportFileKind, type ReadResult } from "./read-file";

export const PARSE_TIMEOUT_MS = 15_000;
/** Old-generation heap for one parse; the worst legitimate file uses ~250 MB. */
export const PARSE_HEAP_MB = 512;
const MAX_CONCURRENT_PARSES = 2;

let limits = { timeoutMs: PARSE_TIMEOUT_MS, heapMb: PARSE_HEAP_MB };

/** `scripts/verify-customer-import.ts` shrinks these to trip them on purpose. */
export function setParseLimitsForTests(next: Partial<typeof limits> | null): void {
  limits = next ? { ...limits, ...next } : { timeoutMs: PARSE_TIMEOUT_MS, heapMb: PARSE_HEAP_MB };
}

const WORKER_FILE = join(process.cwd(), "build", "workers", "customer-import-parse.cjs");
const BUILD_SCRIPT = join(process.cwd(), "scripts", "build-import-worker.mjs");

let bundleReady = false;

function ensureBundle(): string {
  if (bundleReady) return WORKER_FILE;
  if (process.env.NODE_ENV !== "production") {
    execFileSync(process.execPath, [BUILD_SCRIPT], { stdio: "ignore" });
  } else if (!existsSync(WORKER_FILE)) {
    // Fail closed: never fall back to parsing on the main thread.
    throw new Error(`customer import worker missing at ${WORKER_FILE}; run npm run build`);
  }
  bundleReady = true;
  return WORKER_FILE;
}

/**
 * `Worker` taken from the runtime, not imported. Turbopack recognises
 * `new Worker(...)` on an imported `worker_threads` and replaces it with a
 * copy of the worker file bundled at build time (ignoring
 * `turbopackIgnore`), so the path checked and built above would not be
 * the one that runs.
 */
function workerClass(): typeof WorkerType {
  return process.getBuiltinModule("node:worker_threads").Worker;
}

let activeParses = 0;
const parseQueue: (() => void)[] = [];

async function withParseSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeParses >= MAX_CONCURRENT_PARSES) {
    await new Promise<void>((resolve) => parseQueue.push(resolve));
  } else {
    activeParses++;
  }
  try {
    return await fn();
  } finally {
    const next = parseQueue.shift();
    // Hand the slot straight to the next waiter; otherwise release it.
    if (next) next();
    else activeParses--;
  }
}

type WorkerReply = { ok: true; result: ReadResult } | { ok: false; code: ImportFileErrorCode };

function runOnce(kind: ImportFileKind, bytes: Uint8Array, sheet: string | null): Promise<ReadResult> {
  const file = ensureBundle();
  return new Promise((resolve, reject) => {
    const worker = new (workerClass())(file, {
      env: {},
      execArgv: [],
      stdout: true,
      stderr: true,
      resourceLimits: {
        maxOldGenerationSizeMb: limits.heapMb,
        maxYoungGenerationSizeMb: 64,
        stackSizeMb: 4,
      },
    });
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void worker.terminate();
      fn();
    };
    const tooComplex = (why: string) =>
      finish(() => {
        console.error("[customer-import] parse worker stopped", { why });
        reject(new ImportFileError("too_complex"));
      });
    const timer = setTimeout(() => tooComplex("timeout"), limits.timeoutMs);

    worker.once("message", (reply: WorkerReply) =>
      finish(() => (reply.ok ? resolve(reply.result) : reject(new ImportFileError(reply.code)))),
    );
    // ERR_WORKER_OUT_OF_MEMORY and anything else thrown outside the handler.
    worker.once("error", (err) => tooComplex((err as { code?: string }).code ?? "error"));
    worker.once("exit", (code) => tooComplex(`exit ${code}`));

    // Copy: the caller may still need its bytes (the draft uploads them).
    const copy = new Uint8Array(bytes); // a fresh, transferable buffer (Buffer pools are not)
    worker.postMessage({ kind, bytes: copy, sheet }, [copy.buffer]);
  });
}

export function parseImportFile(
  kind: ImportFileKind,
  bytes: Uint8Array,
  sheet: string | null,
): Promise<ReadResult> {
  return withParseSlot(() => runOnce(kind, bytes, sheet));
}
