'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  ANALYZE_GUIDE_ASK_EVENT,
  ANALYZE_GUIDE_EVENT,
  closeGuideAfter,
  endGuide,
  guideAfter,
  guideOn,
  startGuide,
  type OpeningStore,
} from '@/lib/analyze-opening';

/** `localStorage` / `sessionStorage`, or null where they cannot be reached (private window, blocked site data). */
export function localStore(): OpeningStore | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function sessionStore(): OpeningStore | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function announce(): void {
  try {
    window.dispatchEvent(new Event(ANALYZE_GUIDE_EVENT));
  } catch {
    /* no window: nothing to tell */
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(ANALYZE_GUIDE_EVENT, onChange);
  return () => window.removeEventListener(ANALYZE_GUIDE_EVENT, onChange);
}

/** Starts the guide for a project in this tab — after the opening screen, or from Help. */
export function beginAnalyzeGuide(projectId: string): void {
  startGuide(localStore(), sessionStore(), projectId);
  announce();
}

/**
 * The guide through the three views, as this tab holds it (`lib/analyze-opening.ts`, ADR-146): whether it runs for
 * this project, whether its closing line stands, and the three ways out. Every view reads it, so the guide follows
 * the view switch; a change in one is announced to the others in this tab. Help's "Guide: the three views" starts it
 * again from any view.
 */
export function useAnalyzeGuide(projectId: string | null): {
  on: boolean;
  after: boolean;
  end: () => void;
  closeAfter: () => void;
} {
  const id = projectId ?? '';
  // One string per state, so the store's snapshots compare by value; '00' on the server.
  const snapshot = useSyncExternalStore(
    subscribe,
    () => `${guideOn(sessionStore(), id) ? 1 : 0}${guideAfter(sessionStore(), id) ? 1 : 0}`,
    () => '00',
  );
  useEffect(() => {
    const onAsk = () => {
      if (id) beginAnalyzeGuide(id);
    };
    window.addEventListener(ANALYZE_GUIDE_ASK_EVENT, onAsk);
    return () => window.removeEventListener(ANALYZE_GUIDE_ASK_EVENT, onAsk);
  }, [id]);
  const end = useCallback(() => {
    endGuide(sessionStore(), id);
    announce();
  }, [id]);
  const closeAfter = useCallback(() => {
    closeGuideAfter(sessionStore());
    announce();
  }, []);
  return { on: snapshot[0] === '1', after: snapshot[1] === '1', end, closeAfter };
}
