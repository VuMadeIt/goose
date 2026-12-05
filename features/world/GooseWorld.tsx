"use client";
/**
 * The home scene: lake + goose + composer + release card, wired to real events.
 * Animation and sound are presentation only; the live region and buttons work without them.
 */
import { useReducedMotion } from "motion/react";
import { useCallback, useEffect } from "react";
import type { Actor, EventStream } from "@/shared/contracts";
import { Composer, ReleaseCard, useComposeFlow, type ComposeAdapter } from "@/features/compose";
import { SoundToggle, useAudio } from "@/lib/audio/react";
import { MODE_TEXT } from "./choreography";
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
};

export function GooseWorld({ stream, actor, adapter, onOpenConversation, onReleased, readConversationIds, corner }: Props) {
  const reduced = !!useReducedMotion();
  const audio = useAudio();
  const { scene, dispatch, openEnvelope, markRead } = useSceneController({ stream, actor, audio, reduced, onOpenConversation });
  useEffect(() => {
    for (const id of readConversationIds ?? []) markRead(id);
  }, [readConversationIds, markRead]);
  const compose = useComposeFlow(adapter, { onReleased });
  const { phase } = compose.state;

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
      <LakeScene scene={scene} reduced={reduced} onEnvelope={openEnvelope} onRippleDone={onRippleDone} onPoke={onPoke} />

      <p className="sr-only" role="status" aria-live="polite">
        {MODE_TEXT[scene.mode]}
      </p>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-end gap-2 p-3">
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
