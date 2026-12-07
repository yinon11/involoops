/**
 * Geometry check for the toggle switch in both reading directions.
 *
 * The switch thumb is moved with a transform, and a transform is
 * physical: it does not flip when the document direction does. That is
 * invisible in English and broken in Hebrew, which is this product's
 * default — so it needs a test that actually measures pixels rather than
 * one that reads the class list.
 *
 * It renders the real `<Switch>` through react-dom/server, compiles the
 * project's own Tailwind CSS, and asserts in a headless browser that the
 * thumb is inside the track and at the correct end of it, for every
 * combination of {ltr, rtl} x {on, off}. Rendering the real component
 * rather than a copy of its markup is the point: the test tracks the
 * component, and cannot drift from it.
 *
 * Run: `npx tsx scripts/verify-rtl-switch.tsx [outDir]`
 * Needs no database and no server.
 */

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

type Result = { name: string; ok: boolean; detail: string };
const results: Result[] = [];
function record(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  const badge = ok ? "\x1b[32mPASS\x1b[0m" : "\x1b[31mFAIL\x1b[0m";
  console.log(`${badge}  ${name}${detail ? ` — ${detail}` : ""}`);
}

/** Tolerance in px: borders and sub-pixel layout, not a licence to be wrong. */
const EPS = 0.75;

async function main() {
  const outDir = process.argv[2];
  if (outDir) mkdirSync(outDir, { recursive: true });

  const { Switch } = await import("@/components/ui/switch");
  const postcss = (await import("postcss")).default;
  const tailwind = (await import("@tailwindcss/postcss")).default;
  const puppeteer = (await import("puppeteer")).default;

  const sw = (checked: boolean) =>
    React.createElement(Switch, { checked, onCheckedChange: () => {} });

  const body = (["ltr", "rtl"] as const)
    .map(
      (dir) => `
      <section dir="${dir}" data-dir="${dir}" style="padding:24px">
        <div data-case="${dir}-on">${renderToStaticMarkup(sw(true))}</div>
        <div data-case="${dir}-off">${renderToStaticMarkup(sw(false))}</div>
      </section>`,
    )
    .join("");

  // The project's own stylesheet, so the test sees the classes the app
  // actually ships rather than a reconstruction of them.
  const cssPath = resolve(process.cwd(), "src/app/globals.css");
  const compiled = await postcss([tailwind()]).process(readFileSync(cssPath, "utf8"), {
    from: cssPath,
  });

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${compiled.css}</style></head><body style="margin:0;background:#fff">${body}</body></html>`;

  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 420, height: 320 });
    await page.setContent(html, { waitUntil: "load" });

    const boxes = await page.evaluate(() =>
      [...document.querySelectorAll("[data-case]")].map((el) => {
        const root = el.querySelector('[role="switch"]')!;
        const thumb = root.querySelector("span")!;
        const r = root.getBoundingClientRect();
        const t = thumb.getBoundingClientRect();
        return {
          key: (el as HTMLElement).dataset.case!,
          root: { left: r.left, right: r.right, width: r.width },
          thumb: { left: t.left, right: t.right, width: t.width },
        };
      }),
    );

    for (const b of boxes) {
      const [dir, state] = b.key.split("-");
      const overflowStart = b.root.left - b.thumb.left;
      const overflowEnd = b.thumb.right - b.root.right;
      const contained = overflowStart <= EPS && overflowEnd <= EPS;

      record(
        `${b.key}: the thumb stays inside the track`,
        contained,
        contained
          ? "contained"
          : `escapes by ${Math.max(overflowStart, overflowEnd).toFixed(1)}px on the ${overflowEnd > overflowStart ? "right" : "left"}`,
      );

      // Containment alone is not enough: a thumb that never moves is also
      // "inside". Check it sits at the end the state calls for.
      const atLeft = Math.abs(b.thumb.left - b.root.left) <= 2 + EPS;
      const atRight = Math.abs(b.thumb.right - b.root.right) <= 2 + EPS;
      const wantRight = (dir === "ltr") === (state === "on");
      record(
        `${b.key}: the thumb sits at the ${wantRight ? "right" : "left"} end`,
        wantRight ? atRight : atLeft,
        `thumb ${b.thumb.left.toFixed(0)}–${b.thumb.right.toFixed(0)} within track ${b.root.left.toFixed(0)}–${b.root.right.toFixed(0)}`,
      );
    }

    if (outDir) {
      for (const dir of ["ltr", "rtl"]) {
        const el = await page.$(`section[data-dir="${dir}"]`);
        if (el) await el.screenshot({ path: join(outDir, `switch-${dir}.png`) });
      }
      console.log(`\nscreenshots written to ${outDir}`);
    }
  } finally {
    await browser.close();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length === 0 ? 0 : 1);
}

void main();
