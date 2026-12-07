"use client";

import { useState } from "react";
import { DemoCards, DemoDialog, type DemoAssistant } from "@/app/[locale]/_landing/demo-videos";

type LocaleCut = {
  play: string;
  close: string;
  chooseAi: string;
  assistants: DemoAssistant[];
};

/**
 * The home-page demo, on the developers page. Claude and ChatGPT are the
 * assistant switch inside the player. English and Hebrew are the two cuts.
 */
export function McpDemo({ cuts }: { cuts: { en: LocaleCut; he: LocaleCut } }) {
  const [locale, setLocale] = useState<"en" | "he">("en");
  const cut = cuts[locale];

  return (
    <div id="mcp-videos" className="scroll-mt-20">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-slate-500">Language</span>
        <div role="radiogroup" aria-label="Video language" className="inline-flex rounded-full border border-slate-200 bg-white p-1">
          {(
            [
              ["en", "English"],
              ["he", "עברית"],
            ] as const
          ).map(([id, label]) => {
            const active = locale === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setLocale(id)}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                  active ? "bg-slate-950 text-white" : "text-slate-600 hover:text-slate-950"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <div dir={locale === "he" ? "rtl" : "ltr"} lang={locale}>
        <DemoCards assistants={cut.assistants} playLabel={cut.play} chooseLabel={cut.chooseAi} />
        <DemoDialog assistants={cut.assistants} closeLabel={cut.close} chooseLabel={cut.chooseAi} />
      </div>
    </div>
  );
}
