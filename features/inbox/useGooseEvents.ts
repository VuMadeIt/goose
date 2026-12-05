"use client";
import { useEffect, useRef, useState } from "react";
import type { GooseEvent } from "@/shared/contracts";

/**
 * Subscribes to my scoped events over SSE (/api/deliveries/events). If the stream fails,
 * falls back to calling `onEvent(null)` on a polling interval so views can refetch.
 * While live it still calls `onEvent(null)` every `backstopMs`: the event bus is per server
 * process, so with several instances an open stream can miss an event published elsewhere.
 * Events are de-duplicated by id, so a reconnect never replays an arrival twice.
 */
export function useGooseEvents(onEvent: (e: GooseEvent | null) => void, opts: { enabled?: boolean; pollMs?: number; backstopMs?: number; identity?: string | null } = {}) {
  const { enabled = true, pollMs = 8000, backstopMs = 30_000, identity = null } = opts;
  const cb = useRef(onEvent);
  useEffect(() => {
    cb.current = onEvent;
  });
  const [mode, setMode] = useState<"connecting" | "live" | "polling">("connecting");

  useEffect(() => {
    if (!enabled) return;
    const seen = new Set<string>();
    let poll: ReturnType<typeof setInterval> | null = null;
    const startPolling = () => {
      if (poll) return;
      setMode("polling");
      poll = setInterval(() => cb.current(null), pollMs);
    };
    if (typeof EventSource === "undefined") {
      startPolling();
      return () => {
        if (poll) clearInterval(poll);
      };
    }
    const backstop = setInterval(() => {
      if (!poll) cb.current(null);
    }, backstopMs);
    const es = new EventSource("/api/deliveries/events");
    let opened = false;
    es.addEventListener("open", () => {
      // A reconnect may land on another server instance that can't replay what we missed: refetch.
      if (opened) cb.current(null);
      opened = true;
      setMode("live");
      if (poll) {
        clearInterval(poll);
        poll = null;
      }
    });
    es.addEventListener("goose", (m) => {
      const e = JSON.parse((m as MessageEvent).data) as GooseEvent;
      if (seen.has(e.id)) return;
      seen.add(e.id);
      cb.current(e);
    });
    es.addEventListener("error", () => {
      if (es.readyState === EventSource.CLOSED) startPolling();
    });
    return () => {
      es.close();
      clearInterval(backstop);
      if (poll) clearInterval(poll);
    };
    // Reconnect when the signed-in identity changes (the stream is scoped by session cookie).
  }, [enabled, pollMs, backstopMs, identity]);

  return mode;
}
