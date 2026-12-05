"use client";
/**
 * The home scene: lake + goose + composer + release card, wired to real events.
 * Animation and sound are presentation only; the live region and buttons work without them.
 */
import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import type { Actor, Candidate, EventStream, GooseEvent } from "@/shared/contracts";
import { Composer, ReleaseCard, useComposeFlow, type ComposeAdapter } from "@/features/compose";
import { SoundToggle, useAudio } from "@/lib/audio/react";
import { MODE_TEXT } from "./choreography";
import { IslandsScene } from "./islands/IslandsScene";
import { LakeScene } from "./LakeScene";
import { useSceneController } from "./useSceneController";

type Props = {
  stream: EventStream;
  actor: Actor;
  adapter: ComposeAdapter;
  onOpenConversation?: (conversationId: string) => void;
  onReleased?: (bottleId: string) => void;
  /** Conversations the sender already read elsewhere (inbox): the goose stops offering them. */
  readConversationIds?: string[];
  /** Extra controls rendered top-right (dev tools, etc.). */
  corner?: React.ReactNode;
  /** Opens the friends panel (from the islands view's empty state). */
  onOpenFriends?: () => void;
};

export type WorldView = "lake" | "islands";

export function GooseWorld({ stream, actor, adapter, onOpenConversation, onReleased, readConversationIds, corner, onOpenFriends }: Props) {
  const reduced = !!useReducedMotion();
  const audio = useAudio();
  const { scene, dispatch, openEnvelope, markRead } = useSceneController({ stream, actor, audio, reduced, onOpenConversation });
  useEffect(() => {
    for (const id of readConversationIds ?? []) markRead(id);
  }, [readConversationIds, markRead]);
  // The workspace's event stream carries deliveries only; the search's own events come through the adapter.
  const onDiscoveryEvent = useCallback((event: GooseEvent) => dispatch({ type: "event", event }), [dispatch]);
  const compose = useComposeFlow(adapter, { onReleased, onDiscoveryEvent });
  const { phase } = compose.state;
  const [view, setView] = useState<WorldView>("lake");
  // The islands keep showing who the latest search found after the release card closes.
  const latestResult = compose.state.result;
  const latestGoal = compose.state.goal?.goal ?? null;
  const [found, setFound] = useState<{ candidates: Candidate[]; runId: string | null; goal: string | null }>({ candidates: [], runId: null, goal: null });
  useEffect(() => {
    if (!latestResult) return;
    const t = setTimeout(() => setFound({ candidates: latestResult.candidates, runId: latestResult.runId, goal: latestGoal }), 0);
    return () => clearTimeout(t);
  }, [latestResult, latestGoal]);

  // Compose phases → goose: releasing picks up the letter; a failed release puts it down.
  useEffect(() => {
    if (phase === "releasing") dispatch({ type: "ui.preparing" });
    if (phase === "review" && compose.state.error) dispatch({ type: "ui.release_failed" });
  }, [phase, compose.state.error, dispatch]);

  // After a release, the composer resets for the next thought.
  const composeDispatch = compose.dispatch;
  useEffect(() => {
    if (phase !== "released") return;
    const t = setTimeout(() => composeDispatch({ type: "reset" }), 1200);
    return () => clearTimeout(t);
  }, [phase, composeDispatch]);

  const onRippleDone = useCallback((bottleId: string) => dispatch({ type: "ripple.done", bottleId }), [dispatch]);
  const delivering = scene.mode === "delivering";
  // Taps are decoration: a sound if sound is on, nothing else.
  const onPoke = useCallback(
    (what: "goose" | "water" | "flock" | "cloud") => {
      if (what === "goose" || what === "flock") audio?.play("listen");
      else if (what === "water") audio?.play("research");
    },
    [audio],
  );

  return (
    <div className="absolute inset-0 overflow-hidden">
      {view === "lake" ? (
        <LakeScene scene={scene} reduced={reduced} onEnvelope={openEnvelope} onRippleDone={onRippleDone} onPoke={onPoke} />
      ) : (
        <IslandsScene found={found.candidates} foundRunId={found.runId} goal={found.goal} research={scene.islands} researchRunId={scene.runId} reduced={reduced} onOpenFriends={onOpenFriends} />
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {MODE_TEXT[scene.mode]}
      </p>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
        <ViewSwitch view={view} onChange={setView} />
        <div className="pointer-events-auto flex items-center gap-2">
          {corner}
          <SoundToggle />
        </div>
      </div>

      {/* Keyboard/no-animation equivalent of the envelope hotspot. */}
      {delivering && (
        <div className="pointer-events-none absolute inset-x-0 top-14 flex justify-center px-4">
          <button
            type="button"
            onClick={openEnvelope}
            className="pointer-events-auto rounded-full bg-white/85 px-4 py-1.5 text-sm font-medium text-ui-ink shadow-md backdrop-blur-md hover:bg-white"
          >
            Goose brought a reply · Open it
          </button>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-3 px-4 pb-5 md:pb-8">
        {(phase === "review" || phase === "releasing") && (
          // Sits to the right on wide screens so it never covers the goose on the dock (spec §3).
          <div className="w-full md:ml-auto md:mr-[3%] md:w-[min(30rem,52%)]">
            <ReleaseCard state={compose.state} dispatch={compose.dispatch} onRelease={compose.release} blocker={compose.blocker} />
          </div>
        )}
        {phase === "searching" && (
          <p className="mx-auto rounded-full bg-white/70 px-3 py-1 text-sm text-ui-ink backdrop-blur-sm" role="status">
            Goose is looking around the lake…
          </p>
        )}
        <Composer
          phase={phase}
          transcript={compose.state.transcript}
          options={compose.state.turn?.clarifyingOptions ?? []}
          error={phase === "review" ? null : compose.state.error}
          onSay={compose.say}
          onListening={(on) => dispatch({ type: "ui.listening", on })}
        />
      </div>
    </div>
  );
}

/** Lake ⇄ Islands. The lake is where Goose carries letters; the islands show who you're connected to. */
function ViewSwitch({ view, onChange }: { view: WorldView; onChange: (v: WorldView) => void }) {
  const opt = (v: WorldView, label: string, icon: React.ReactNode) => (
    <button
      type="button"
      role="radio"
      aria-checked={view === v}
      onClick={() => onChange(v)}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${view === v ? "bg-deep-water text-white shadow-sm" : "text-ui-ink hover:bg-white"}`}
    >
      {icon}
      {label}
    </button>
  );
  return (
    <div role="radiogroup" aria-label="World view" className="pointer-events-auto flex gap-0.5 rounded-full border border-white/70 bg-white/75 p-0.5 shadow-sm backdrop-blur-sm">
      {opt("lake", "Lake", <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden><path d="M1 10q2-2 4 0t4 0 4 0 2 0M1 13q2-2 4 0t4 0 4 0 2 0" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" /></svg>)}
      {opt("islands", "Islands", <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden><ellipse cx="5" cy="10" rx="4" ry="2" fill="currentColor" opacity=".8" /><ellipse cx="12" cy="7" rx="3" ry="1.6" fill="currentColor" opacity=".55" /><path d="M8.5 9.5 L 10 8" stroke="currentColor" strokeWidth="1.2" /></svg>)}
    </div>
  );
}
