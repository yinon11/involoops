/**
 * Bundle the customer-import parser into one self-contained file for the
 * worker thread (see src/lib/customers/import/parse-in-worker.ts).
 *
 *   node scripts/build-import-worker.mjs
 *
 * Runs as part of `npm run build`. Output: build/workers/customer-import-parse.cjs
 * (gitignored). Everything the parser needs (jszip, iconv-lite) is inlined,
 * so the worker loads no node_modules at runtime.
 */

import { build } from "esbuild";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

await build({
  entryPoints: [join(root, "src/lib/customers/import/parse-worker.ts")],
  outfile: join(root, "build/workers/customer-import-parse.cjs"),
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  legalComments: "none",
  logLevel: "warning",
});
