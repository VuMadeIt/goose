"use client";
import { useCallback, useEffect, useReducer, useRef } from "react";
import type { GooseEvent } from "@/shared/contracts";
import type { ComposeAdapter } from "./adapter";
import { composeReducer, initialComposeState, releaseBlocker, type ComposeState } from "./flow";

const newKey = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** Drives the compose flow against an adapter. Animation never decides state; this does. */
export function useComposeFlow(
  adapter: ComposeAdapter,
  opts: { onReleased?: (bottleId: string) => void; onDiscoveryEvent?: (e: GooseEvent) => void } = {},
) {
  const [state, dispatch] = useReducer(composeReducer, initialComposeState);
  const onDiscoveryEvent = useRef(opts.onDiscoveryEvent);
  useEffect(() => {
    onDiscoveryEvent.current = opts.onDiscoveryEvent;
  }, [opts.onDiscoveryEvent]);
  const stateRef = useRef<ComposeState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  // One key per approved draft: double clicks and retries hit the same bottle.
  const idemKey = useRef<string>("");

  const say = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      const s = stateRef.current;
      if (!text || s.phase === "thinking" || s.phase === "searching" || s.phase === "releasing") return;
      dispatch({ type: "user_said", text });
      const messages = [...s.transcript, { role: "user" as const, text }];
      try {
        const turn = await adapter.chat({ messages: messages.slice(-12), clarificationAsked: s.clarificationAsked });
        dispatch({ type: "goose_replied", turn });
        if (!turn.clarifyingQuestion && turn.draftMessage) {
          idemKey.current = newKey();
          try {
            const result = await adapter.discover({
              goal: turn.draftMessage,
              audience: { description: turn.audienceDescription, tags: turn.audienceTags, intent: turn.intent, directFriendsOnly: false, ...(turn.wantedCount ? { wantedCount: turn.wantedCount } : {}) },
            }, { onEvent: (e) => onDiscoveryEvent.current?.(e) });
            dispatch({ type: "discovered", result });
          } catch (e) {
            dispatch({ type: "failed", message: e instanceof Error ? e.message : "The search failed", backTo: "idle" });
          }
        }
      } catch (e) {
        dispatch({ type: "failed", message: e instanceof Error ? e.message : "Goose didn't hear that", backTo: "idle" });
      }
    },
    [adapter],
  );

  const release = useCallback(async () => {
    const s = stateRef.current;
    if (releaseBlocker(s)) return;
    dispatch({ type: "release_started" });
    if (!idemKey.current) idemKey.current = newKey();
    try {
      const { bottleId } = await adapter.release({
        draft: { body: s.body.trim(), audienceDescription: s.audienceDescription.trim(), discoveryRunId: s.result?.runId ?? null },
        selectedCandidateRowIds: s.selected,
        expiry: s.expiry,
        idempotencyKey: idemKey.current,
      });
      dispatch({ type: "released", bottleId });
      opts.onReleased?.(bottleId);
    } catch (e) {
      dispatch({ type: "failed", message: e instanceof Error ? e.message : "Release failed. Try again.", backTo: "review" });
    }
  }, [adapter, opts]);

  return { state, dispatch, say, release, blocker: releaseBlocker(state) };
}
