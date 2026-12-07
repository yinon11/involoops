/**
 * Delete the stored quote PDFs left behind by the removed price-quote feature.
 *
 * The feature wrote one object per sent quote at `{userId}/quotes-pdf/{number}.pdf`
 * (`quotePdfKey` in the deleted `src/lib/quotes/generate-quote-pdf.ts`). Dropping
 * the `quotes` table removes every reference to them, so without this they sit in
 * the bucket forever, unreachable and still billed for.
 *
 * It scans the whole bucket and filters on the `/quotes-pdf/` segment rather than
 * listing per user, because a prefix cannot contain a wildcard in the middle and
 * this also catches objects whose owning user row is already gone. The scan is
 * metadata only.
 *
 * DRY RUN BY DEFAULT. It prints what it would delete and exits. Pass `--delete`
 * to actually remove them — that is irreversible, and any quote PDF link already
 * sent to a customer stops working.
 *
 *   npx tsx scripts/cleanup-quote-pdfs.ts            # list only
 *   npx tsx scripts/cleanup-quote-pdfs.ts --delete   # remove them
 *
 * Run it on the host that has the production `.env` (the same place
 * `scripts/backup-db-to-s3.sh` runs), and take a backup first.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function loadEnvFile() {
  try {
    const raw = readFileSync(resolve(process.cwd(), ".env"), "utf8");
    for (const line of raw.split("\n")) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const eq = t.indexOf("=");
      if (eq === -1) continue;
      const key = t.slice(0, eq).trim();
      let val = t.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = val;
    }
  } catch {
    /* no .env */
  }
}
loadEnvFile();

/** The segment every quote PDF key carries, and nothing else does. */
const QUOTE_PDF_SEGMENT = "/quotes-pdf/";

async function main() {
  const apply = process.argv.includes("--delete");

  const bucket = process.env.S3_BUCKET;
  if (!bucket) {
    console.error("S3_BUCKET is not set — run this where the .env lives.");
    process.exit(1);
  }

  const { ListObjectsV2Command, DeleteObjectsCommand } = await import(
    "@aws-sdk/client-s3"
  );
  const { getS3ServerClient } = await import("../src/lib/s3-clients");
  const s3 = getS3ServerClient();

  const keys: string[] = [];
  let scanned = 0;
  let token: string | undefined;
  do {
    const page = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        ContinuationToken: token,
      }),
    );
    for (const o of page.Contents ?? []) {
      scanned += 1;
      if (o.Key && o.Key.includes(QUOTE_PDF_SEGMENT)) keys.push(o.Key);
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);

  console.log(`Scanned ${scanned} objects in "${bucket}".`);
  if (keys.length === 0) {
    console.log("No quote PDFs found — nothing to do.");
    return;
  }
  console.log(`Found ${keys.length} quote PDF(s):`);
  for (const k of keys) console.log(`  ${k}`);

  if (!apply) {
    console.log(
      "\nDry run. Nothing was deleted. Re-run with --delete to remove them.",
    );
    return;
  }

  // `DeleteObjects` takes at most 1000 keys per call.
  let deleted = 0;
  for (let i = 0; i < keys.length; i += 1000) {
    const batch = keys.slice(i, i + 1000);
    const res = await s3.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
      }),
    );
    deleted += batch.length - (res.Errors?.length ?? 0);
    for (const e of res.Errors ?? []) {
      console.error(`  FAILED ${e.Key}: ${e.Code} ${e.Message}`);
    }
  }
  console.log(`\nDeleted ${deleted}/${keys.length} quote PDF(s).`);
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
