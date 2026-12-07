"use client";

import { useSyncExternalStore } from "react";

/** Browser preference for the language printed on a new document. */
export const DOC_LANGUAGE_STORAGE_KEY = "involoops.docLanguage";

const CHANGE_EVENT = "involoops-doc-language";

export type DocLanguage = "he" | "en";

export function isDocLanguage(
  value: string | null | undefined,
): value is DocLanguage {
  return value === "he" || value === "en";
}

function readStored(): DocLanguage | null {
  try {
    const raw = window.localStorage.getItem(DOC_LANGUAGE_STORAGE_KEY);
    return isDocLanguage(raw) ? raw : null;
  } catch {
    return null;
  }
}

function subscribe(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(CHANGE_EVENT, onStoreChange);
  };
}

/** Remember an explicit document-language choice. Absent means "follow the site". */
export function writeStoredDocLanguage(language: DocLanguage): void {
  try {
    window.localStorage.setItem(DOC_LANGUAGE_STORAGE_KEY, language);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    /* private mode or storage disabled */
  }
}

function serverSnapshot(): null {
  return null;
}

/** The user's saved document language, or null when they have never set one. */
export function useStoredDocLanguage(): DocLanguage | null {
  return useSyncExternalStore(subscribe, readStored, serverSnapshot);
}

/**
 * Language for a new document's preview and PDF labels.
 * The site language wins until the user picks a document language.
 */
export function useDocLanguage(siteLocale: string): DocLanguage {
  const stored = useStoredDocLanguage();
  if (stored) return stored;
  return siteLocale === "he" ? "he" : "en";
}
