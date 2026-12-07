"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { Play, X } from "lucide-react";
import { AiLogo } from "./ai-logos";

export type DemoVideo = {
  key: string;
  label: string;
  title: string;
  body: string;
  duration: string;
  poster: string;
  /** In order of preference; the browser plays the first it can decode. */
  sources: readonly { src: string; type: string }[];
};

/** One AI's cut of the demo: the same steps, recorded in that AI. */
export type DemoAssistant = {
  id: string;
  name: string;
  videos: readonly DemoVideo[];
};

// Triggers live in different sections of a server-rendered page, so they reach
// the one dialog through a DOM event rather than a shared React parent.
const OPEN_EVENT = "involoops:open-demo";

// The AI whose videos are shown is one choice shared by the cards and the
// dialog, and remembered on this device. Until a visitor picks, the first
// assistant is shown, which is also what the server renders.
const AI_KEY = "involoops:demo-ai";
const AI_EVENT = "involoops:demo-ai";
let chosenInMemory: string | null = null; // when storage is blocked

function subscribeAi(onChange: () => void) {
  window.addEventListener(AI_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(AI_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readAi(): string | null {
  try {
    return window.localStorage.getItem(AI_KEY) ?? chosenInMemory;
  } catch {
    return chosenInMemory;
  }
}

function chooseAi(id: string) {
  chosenInMemory = id;
  try {
    window.localStorage.setItem(AI_KEY, id);
  } catch {
    // Private mode or blocked storage: the in-memory choice still applies.
  }
  window.dispatchEvent(new Event(AI_EVENT));
}

function useAssistant(assistants: readonly DemoAssistant[]): DemoAssistant {
  const id = useSyncExternalStore(subscribeAi, readAi, () => null);
  return assistants.find((assistant) => assistant.id === id) ?? assistants[0];
}

/** Segmented control that picks whose videos play. */
function AiSwitch({
  assistants,
  value,
  label,
  dark = false,
}: {
  assistants: readonly DemoAssistant[];
  value: string;
  label: string;
  dark?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`inline-flex flex-shrink-0 rounded-full p-1 ${
        dark ? "bg-white/10" : "border border-border bg-white shadow-sm"
      }`}
    >
      {assistants.map((assistant) => {
        const active = assistant.id === value;
        return (
          <button
            key={assistant.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => chooseAi(assistant.id)}
            className={`inline-flex items-center gap-2 rounded-full py-1.5 text-sm font-semibold transition ${
              dark ? "px-3 sm:px-4" : "px-4"
            } ${
              active
                ? dark
                  ? "bg-white text-slate-950"
                  : "bg-slate-950 text-white"
                : dark
                  ? "text-white/70 hover:text-white"
                  : "text-slate-600 hover:text-slate-950"
            }`}
          >
            <AiLogo id={assistant.id} className="h-4 w-4" />
            {/* The dialog's bar is tight on phones: logos only there. */}
            <span className={dark ? "sr-only sm:not-sr-only" : undefined}>{assistant.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The demo section's AI switch and video cards. */
export function DemoCards({
  assistants,
  playLabel,
  chooseLabel,
}: {
  assistants: readonly DemoAssistant[];
  playLabel: string;
  chooseLabel: string;
}) {
  const assistant = useAssistant(assistants);
  return (
    <>
      <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
        <span className="text-sm font-medium text-muted-foreground">{chooseLabel}</span>
        <AiSwitch assistants={assistants} value={assistant.id} label={chooseLabel} />
      </div>
      <ol className="mx-auto mt-8 grid max-w-5xl gap-8 md:grid-cols-2">
        {assistant.videos.map((video, idx) => (
          <li key={video.key}>
            <DemoTrigger
              index={idx}
              label={`${playLabel}: ${video.title} (${assistant.name})`}
              className="group relative block w-full overflow-hidden rounded-2xl border border-border bg-slate-950 shadow-xl transition hover:-translate-y-0.5 hover:shadow-2xl"
            >
              <Image
                src={video.poster}
                alt=""
                width={1280}
                height={720}
                className="aspect-video w-full object-cover transition group-hover:scale-[1.02]"
              />
              <span className="absolute inset-x-0 top-0 bg-gradient-to-b from-slate-950/90 via-slate-950/60 to-transparent px-5 pb-12 pt-4 text-start text-2xl font-black tracking-tight text-white sm:text-3xl">
                {video.label}
              </span>
              <span className="absolute inset-0 flex items-center justify-center">
                <PlayBadge />
              </span>
              <span className="absolute bottom-3 end-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white">
                <span dir="ltr">{video.duration}</span>
              </span>
            </DemoTrigger>
            <div className="mt-4 flex gap-3">
              <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-teal-500 text-sm font-bold text-white">
                {idx + 1}
              </span>
              <div>
                <h3 className="text-lg font-semibold text-foreground">{video.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{video.body}</p>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

/**
 * The home page's demo player, rendered once. Any `DemoTrigger` on the page
 * opens it on a given video, so the hero button and the demo cards share it.
 *
 * Videos play in order: when one ends the next starts, and the tabs switch
 * directly. The AI switch swaps to the same step in the other AI's cut.
 * Nothing is fetched until the dialog opens.
 */
export function DemoDialog({
  assistants,
  closeLabel,
  chooseLabel,
}: {
  assistants: readonly DemoAssistant[];
  closeLabel: string;
  chooseLabel: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const assistant = useAssistant(assistants);
  const videos = assistant.videos;

  useEffect(() => {
    const onOpen = (event: Event) => setCurrent((event as CustomEvent<number>).detail);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (current !== null && !dialog.open) dialog.showModal();
    if (current === null && dialog.open) dialog.close();
  }, [current]);

  // Every video plays with its narration. One <video> element serves all of
  // them: the click that opened the dialog unlocks sound for that element, and
  // iOS keeps it unlocked for the hand-over to the next video, where a fresh
  // element would only be allowed to play muted. If a browser still refuses,
  // the video waits with its controls showing rather than playing silent.
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.load(); // pick up the new <source> children
    el.play().catch(() => {});
  }, [current, assistant.id]);

  const video = current === null ? null : videos[current];

  return (
    <dialog
      ref={dialogRef}
      aria-label={video?.title}
      // Esc closes the dialog natively; keep state in step with it.
      onClose={() => setCurrent(null)}
      onClick={(event) => {
        if (event.target === event.currentTarget) setCurrent(null);
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-5xl overflow-visible bg-transparent p-0 text-white backdrop:bg-slate-950/85 backdrop:backdrop-blur-sm"
    >
      {video && current !== null && (
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-slate-950 shadow-2xl">
          <div className="flex items-center gap-2 border-b border-white/10 p-2">
            <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
              {videos.map((item, idx) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setCurrent(idx)}
                  aria-pressed={idx === current}
                  className={`flex flex-shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    idx === current ? "bg-white/15 text-white" : "text-white/65 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-teal-500 text-[11px] font-bold">
                    {idx + 1}
                  </span>
                  {item.title}
                  <span className="font-medium text-white/50" dir="ltr">
                    {item.duration}
                  </span>
                </button>
              ))}
            </div>
            <AiSwitch assistants={assistants} value={assistant.id} label={chooseLabel} dark />
            <button
              type="button"
              onClick={() => setCurrent(null)}
              aria-label={closeLabel}
              className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-white/70 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <video
            ref={videoRef}
            poster={video.poster}
            playsInline
            controls
            onEnded={() => {
              if (current < videos.length - 1) setCurrent(current + 1);
            }}
            className="aspect-video w-full bg-black"
          >
            {video.sources.map((source) => (
              <source key={source.src} src={source.src} type={source.type} />
            ))}
          </video>
        </div>
      )}
    </dialog>
  );
}

/** The large round play button on the demo cards, so they read as videos. */
export function PlayBadge() {
  return (
    <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/20 text-white shadow-lg ring-1 ring-white/60 backdrop-blur-sm transition group-hover:scale-110 group-hover:bg-white/30 sm:h-20 sm:w-20">
      <Play className="h-7 w-7 translate-x-0.5 fill-current drop-shadow sm:h-8 sm:w-8" aria-hidden="true" />
    </span>
  );
}

/** A button that opens the page's demo dialog on one of its videos. */
export function DemoTrigger({
  index,
  label,
  className,
  children,
}: {
  index: number;
  /** Accessible name, for triggers whose content is mostly visual. */
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: index }))}
      aria-label={label}
      className={className}
    >
      {children}
    </button>
  );
}
