"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DiscoveryGoal } from "@/shared/contracts";
import { applyEvent, initialRunView, type DiscoveryEvent, type DiscoveryView, type RunView } from "./state";

/**
 * Client view of one discovery run, driven only by the SSE stream. EventSource reconnects
 * with Last-Event-ID, and the reducer drops duplicates, so a refresh/reconnect replays safely.
 */
export function useDiscoveryRun() {
  const [view, setView] = useState<RunView>(initialRunView);
  const [error, setError] = useState<string | null>(null);
  const source = useRef<EventSource | null>(null);
  /** Dev-only: which fixture world and demo sender the run belongs to. */
  const qs = useRef("");

  const close = () => {
    source.current?.close();
    source.current = null;
  };
  useEffect(() => close, []);

  const fetchResult = useCallback(async (runId: string) => {
    const res = await fetch(`/api/discovery/${runId}?${qs.current}`);
    if (!res.ok) return;
    const result = (await res.json()) as DiscoveryView;
    setView((v) => (v.runId === runId ? { ...v, result } : v));
  }, []);

  const follow = useCallback(
    (runId: string) => {
      close();
      const es = new EventSource(`/api/discovery/${runId}/events?${qs.current}`);
      source.current = es;
      es.addEventListener("discovery", (msg) => {
        const e = JSON.parse((msg as MessageEvent<string>).data) as DiscoveryEvent;
        setView((v) => applyEvent(v, e));
        if (e.type === "discovery.completed" || e.type === "discovery.cancelled") {
          close();
          void fetchResult(runId);
        }
      });
      es.onerror = () => {
        if (es.readyState === EventSource.CLOSED) setError("Lost the connection to the run.");
      };
    },
    [fetchResult],
  );

  const start = useCallback(
    async (goal: DiscoveryGoal, world: string, as: string) => {
      qs.current = new URLSearchParams({ world, as }).toString();
      setError(null);
      setView(initialRunView());
      const res = await fetch(`/api/discovery?${qs.current}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(goal),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        setError(res.status === 429 && body?.message ? body.message : "Couldn't start the search. Check the goal and try again.");
        return;
      }
      const { runId } = (await res.json()) as { runId: string };
      setView((v) => ({ ...v, runId }));
      follow(runId);
    },
    [follow],
  );

  const cancel = useCallback(async () => {
    if (view.runId) await fetch(`/api/discovery/${view.runId}/cancel?${qs.current}`, { method: "POST" });
  }, [view.runId]);

  return { view, error, start, cancel };
}

/**
 * Read-only replay of a finished (or still running) run the signed-in sender owns, e.g. the
 * search a sent bottle came from. Key the caller by runId so each run starts from a fresh view.
 */
export function useDiscoveryReplay(runId: string) {
  const [view, setView] = useState<RunView>(initialRunView);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = encodeURIComponent(runId);
    let finished = false;
    const fetchResult = async () => {
      const res = await fetch(`/api/discovery/${id}`).catch(() => null);
      if (!res?.ok) {
        setError("Couldn't load this search.");
        return;
      }
      const result = (await res.json()) as DiscoveryView;
      setView((v) => ({ ...v, result }));
    };
    const es = new EventSource(`/api/discovery/${id}/events`);
    es.addEventListener("discovery", (msg) => {
      const e = JSON.parse((msg as MessageEvent<string>).data) as DiscoveryEvent;
      setView((v) => applyEvent(v, e));
      if (e.type === "discovery.completed" || e.type === "discovery.cancelled") {
        finished = true;
        es.close();
        void fetchResult();
      }
    });
    // No replayable events (another instance, or history cleared): the stored result still draws the routes.
    es.onerror = () => {
      if (!finished && es.readyState === EventSource.CLOSED) void fetchResult();
    };
    return () => es.close();
  }, [runId]);

  return { view, error };
}
