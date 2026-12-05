"use client";
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { AudioManager } from "./AudioManager";

const AudioContextReact = createContext<AudioManager | null>(null);

/** One AudioManager per app. Created lazily on the client; does nothing until unlocked. */
export function AudioProvider({ children }: { children: ReactNode }) {
  const [manager] = useState(() => new AudioManager());
  return <AudioContextReact.Provider value={manager}>{children}</AudioContextReact.Provider>;
}

export function useAudio(): AudioManager | null {
  return useContext(AudioContextReact);
}

/** Re-renders when mute/unlock state changes. */
export function useAudioState() {
  const m = useAudio();
  const snapshot = useSyncExternalStore(
    (fn) => m?.subscribe(fn) ?? (() => {}),
    () => (m ? `${m.isMuted ? 1 : 0}${m.isUnlocked ? 1 : 0}` : "10"),
    () => "10",
  );
  return { muted: snapshot[0] === "1", unlocked: snapshot[1] === "1" };
}

/** Visible sound control. First press unlocks audio (a user gesture), later presses mute/unmute. */
export function SoundToggle({ className = "" }: { className?: string }) {
  const m = useAudio();
  const { muted, unlocked } = useAudioState();
  const on = unlocked && !muted;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "Mute sound" : "Turn sound on"}
      title={on ? "Mute sound" : "Turn sound on"}
      onClick={async () => {
        if (!m) return;
        if (!unlocked) {
          if (muted) m.setMuted(false);
          await m.unlock();
          m.setAmbience(true);
        } else m.setMuted(!muted);
      }}
      className={`scene-ctl w-9 justify-center transition hover:bg-[#fffaf1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-water ${className}`}
    >
      <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9.5h3l4.5-4v13L7 14.5H4z" />
        {on ? (
          <>
            <path d="M15.5 9a4 4 0 0 1 0 6" />
            <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
          </>
        ) : (
          <path d="m16 9.5 5 5m0-5-5 5" />
        )}
      </svg>
    </button>
  );
}
