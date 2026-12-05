"use client";
/**
 * SceneController (W1). Subscribes to the canonical event stream for one actor, feeds the
 * scene state machine, runs clip timers, and plays sound cues once per event id.
 *
 * Replay safety: events delivered synchronously inside subscribe() (history replay) or older
 * than the mount time are treated as replays: they set state without departure animations or
 * sounds. Opened arrivals are persisted so a reload never re-plays them.
 */
import { useCallback, useEffect, useReducer, useRef } from "react";
import type { Actor, EventStream, GooseEvent } from "@/shared/contracts";
import type { AudioManager } from "@/lib/audio/AudioManager";
import { clipMs } from "./choreography";
import { initialSceneState, sceneReducer, SCENE_EVENT_TYPES, type GooseMode, type SceneInput } from "./sceneMachine";

const REPLAY_GRACE_MS = 3000;

function loadPlayed(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(-200) : [];
  } catch {
    return [];
  }
}

function savePlayed(key: string, ids: string[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(ids.slice(-200)));
  } catch {
    /* storage unavailable: arrivals may replay once after reload, never more often */
  }
}

export type SceneControllerOptions = {
  stream: EventStream;
  actor: Actor;
  audio?: AudioManager | null;
  reduced: boolean;
  /** Namespaces persisted "already played" arrivals, e.g. per user. */
  storageKey?: string;
  /** Called when the sender opens a delivered envelope. */
  onOpenConversation?: (conversationId: string) => void;
};

export function useSceneController({ stream, actor, audio, reduced, storageKey, onOpenConversation }: SceneControllerOptions) {
  const key = `goose.scene.played.${storageKey ?? (actor.kind === "profile" ? actor.profileId : actor.guestId)}`;
  const [scene, rawDispatch] = useReducer(sceneReducer, key, (k) => initialSceneState(typeof window === "undefined" ? [] : loadPlayed(k)));
  const audioRef = useRef(audio);
  useEffect(() => {
    audioRef.current = audio;
  }, [audio]);

  const dispatch = useCallback((input: SceneInput) => {
    rawDispatch(input);
    const a = audioRef.current;
    if (!a) return;
    if (input.type === "ui.listening" && input.on) a.play("listen");
    if (input.type === "ui.envelope_opened") a.play("envelope");
  }, []);

  // Subscribe to real events.
  useEffect(() => {
    const mountedAt = Date.now();
    let syncReplay = true;
    const onEvent = (event: GooseEvent) => {
      const replay = syncReplay || Date.parse(event.createdAt) < mountedAt - REPLAY_GRACE_MS;
      rawDispatch({ type: "event", event, replay });
      const a = audioRef.current;
      if (!a) return;
      if (replay) return a.markSeen([event.id]);
      if (event.type === "bottle.released") a.play("release", event.id);
      else if (event.type === "discovery.worker.started") a.play("research", event.id);
      else if (event.type === "discovery.worker.completed") a.play("researchDone", event.id);
      else if (event.type === "friendship.accepted") a.play("friendship", event.id);
      // reply.received sounds when the goose actually starts back (below), bottle.expired when the ripple shows.
    };
    const unsub = stream.subscribe(actor, { types: [...SCENE_EVENT_TYPES, "friendship.accepted"] }, onEvent);
    syncReplay = false;
    return unsub;
    // Actor identity is stable per session; resubscribing on object identity would replay history.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream, actor.kind === "profile" ? actor.profileId : actor.guestId]);

  // Clip timers: the only source of anim.done.
  const clipKey = `${scene.mode}:${scene.current?.eventId ?? ""}`;
  useEffect(() => {
    const clipMode = clipKey.split(":")[0] as GooseMode;
    const ms = clipMs(clipMode, reduced);
    if (ms === undefined) return;
    const t = setTimeout(() => rawDispatch({ type: "anim.done", mode: clipMode }), ms);
    return () => clearTimeout(t);
  }, [clipKey, reduced]);

  const { mode, current } = scene;
  // Signature arrival cue when a real reply starts its trip home (once per reply event).
  useEffect(() => {
    if (mode === "returning" && current) audioRef.current?.play("arrival", `arrival:${current.eventId}`);
  }, [mode, current]);

  useEffect(() => {
    for (const b of scene.ripples) audioRef.current?.play("expiry", `ripple:${b}`);
  }, [scene.ripples]);

  // Persist opened arrivals.
  useEffect(() => {
    if (scene.played.length) savePlayed(key, scene.played);
  }, [key, scene.played]);

  const openEnvelope = useCallback(() => {
    if (mode !== "delivering" || !current) return;
    dispatch({ type: "ui.envelope_opened" });
    onOpenConversation?.(current.conversationId);
  }, [mode, current, dispatch, onOpenConversation]);

  return { scene, dispatch, openEnvelope };
}
