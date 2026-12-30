import type { Locale } from "@/lib/i18n";
import { landingCopy } from "./copy";
import type { DemoAssistant } from "./demo-videos";

/**
 * Each locale has its own cut of the demo videos: narration, captions and
 * title cards in that language, recorded once in each AI. The codecs are
 * spelled out because some Linux Chrome builds decode H.264 but not AAC: told
 * only "video/mp4" they pick the MP4 and play it without sound, told the
 * codecs they skip to the WebM, whose Opus audio every Chrome plays. Keep
 * these strings in step with the files.
 */
export function demoAssistants(locale: Locale): DemoAssistant[] {
  const t = landingCopy[locale];
  return t.demo.assistants.map((assistant) => ({
    id: assistant.id,
    name: assistant.name,
    videos: t.demo.videos.map((video, idx) => {
      // The Claude cut predates the ChatGPT one and keeps its file names.
      const file = `/videos/involoops-${assistant.id === "claude" ? "" : `${assistant.id}-`}${video.key}-${locale}`;
      // Bumped when the Hebrew Claude files change, to skip stale caches.
      const version = assistant.id === "claude" && locale === "he" ? "?v=4" : "";
      return {
        key: video.key,
        label: video.label,
        title: video.title,
        body: assistant.videos[idx].body,
        duration: assistant.videos[idx].duration,
        poster: `${file}-cover.jpg${version}`,
        sources: [
          { src: `${file}.mp4${version}`, type: 'video/mp4; codecs="avc1.640032, mp4a.40.2"' },
          { src: `${file}.webm${version}`, type: 'video/webm; codecs="vp9, opus"' },
        ],
      };
    }),
  }));
}
