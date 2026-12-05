"use client";
/**
 * The reveal after the goose brings a reply home (W1): the route it travelled lights up island by
 * island (you → the friend who carried it → the person who answered), then the letter unfolds
 * with their words, and the chat is one tap away. Real data only: the reply, the name the sender
 * already saw, and the friend on the route. Works with motion reduced (everything just appears).
 */
import { motion, useReducedMotion } from "motion/react";

export type RevealData = {
  /** Their Goose name or @handle as the sender saw it, or "Someone your goose reached". */
  name: string;
  reply: string;
  bottleBody: string | null;
  /** First name of the friend on the route, if there was one. */
  via: string | null;
};

export function ReplyReveal({ data, onOpenChat, onClose }: { data: RevealData | null; onOpenChat: () => void; onClose: () => void }) {
  const reduced = !!useReducedMotion();
  const stops = data ? ["You", ...(data.via ? [data.via] : []), data.name] : [];
  const t = (s: number) => (reduced ? 0 : s);
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="A reply came back"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#3b2d4a]/35 p-4 backdrop-blur-[3px]"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: reduced ? 0 : 24, scale: reduced ? 1 : 0.96 }}
        animate={{ y: 0, scale: 1 }}
        transition={{ duration: t(0.5), ease: [0.2, 0.8, 0.2, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[1.75rem] border border-white/80 bg-gradient-to-b from-[#fffaf2] to-[#fdf0e4] p-5 text-ui-ink shadow-[0_24px_70px_-20px_rgba(60,40,70,0.6)]"
      >
        <p className="text-center text-xs font-semibold uppercase tracking-[0.18em] text-ui-muted">Your goose came home</p>
        {!data ? (
          <p className="py-10 text-center text-sm text-ui-muted" role="status">Unfolding the letter…</p>
        ) : (
          <>
            {/* the route, island by island */}
            <div className="mt-4 flex items-center justify-center" aria-label={`Route: ${stops.join(" to ")}`}>
              {stops.map((s, i) => (
                <div key={i} className="flex items-center">
                  {i > 0 && (
                    <svg viewBox="0 0 48 12" className="mx-1 h-3 w-10 sm:w-12" aria-hidden>
                      <motion.path
                        d="M2 6 Q 24 -2 46 6"
                        fill="none"
                        stroke="#e7a07c"
                        strokeWidth="2"
                        strokeDasharray="3 4"
                        initial={{ pathLength: reduced ? 1 : 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ delay: t(0.25 + i * 0.45), duration: t(0.4) }}
                      />
                    </svg>
                  )}
                  <motion.div
                    initial={{ opacity: reduced ? 1 : 0.25, y: reduced ? 0 : 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: t(0.2 + i * 0.45), duration: t(0.35) }}
                    className="flex flex-col items-center gap-1"
                  >
                    <Island tone={i === 0 ? "home" : i === stops.length - 1 ? "found" : "friend"} delay={t(0.2 + i * 0.45)} reduced={reduced} />
                    <span className="max-w-[6.5rem] truncate text-[11px] font-medium">{s}</span>
                  </motion.div>
                </div>
              ))}
            </div>

            {/* the letter */}
            <motion.div
              initial={{ opacity: 0, rotateX: reduced ? 0 : -70, y: reduced ? 0 : -6 }}
              animate={{ opacity: 1, rotateX: 0, y: 0 }}
              transition={{ delay: t(0.35 + stops.length * 0.45), duration: t(0.6), ease: [0.2, 0.8, 0.2, 1] }}
              style={{ transformOrigin: "top center", perspective: 600 }}
              className="mt-5 rounded-2xl border border-[#ecd6bd] bg-white px-4 py-3.5 shadow-sm"
            >
              <p className="text-xs text-ui-muted">
                <span className="font-semibold text-ui-ink">{data.name}</span> replied{data.via ? `, reached through ${data.via}` : ""}
              </p>
              <p className="mt-1.5 whitespace-pre-wrap text-lg leading-snug">“{data.reply}”</p>
              {data.bottleBody && <p className="mt-2 line-clamp-2 border-t border-dashed border-[#ecd6bd] pt-2 text-[11px] italic text-ui-muted">Your goose carried: “{data.bottleBody}”</p>}
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: t(0.7 + stops.length * 0.45), duration: t(0.3) }}
              className="mt-4 flex items-center justify-center gap-2"
            >
              <button type="button" autoFocus onClick={onOpenChat} className="rounded-full bg-deep-water px-5 py-2 text-sm font-medium text-white shadow-sm hover:bg-deep-water/90">
                Open the chat
              </button>
              <button type="button" onClick={onClose} className="rounded-full px-3 py-2 text-sm text-ui-muted hover:text-ui-ink">
                Later
              </button>
            </motion.div>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}

function Island({ tone, delay, reduced }: { tone: "home" | "friend" | "found"; delay: number; reduced: boolean }) {
  const top = tone === "home" ? "#9cc58e" : tone === "friend" ? "#b9d39a" : "#f2c28f";
  return (
    <svg viewBox="0 0 44 30" className="h-8 w-11" aria-hidden>
      <motion.circle
        cx="22" cy="17" r="15" fill={tone === "found" ? "#f6c99a" : "#cfe3b8"}
        initial={{ opacity: 0, scale: reduced ? 1 : 0.6 }}
        animate={{ opacity: 0.45, scale: 1 }}
        transition={{ delay: delay + 0.1, duration: reduced ? 0 : 0.5 }}
      />
      <ellipse cx="22" cy="21" rx="16" ry="5" fill="#e9d9bd" />
      <ellipse cx="22" cy="18" rx="14" ry="5" fill={top} />
      <path d="M22 17 v-7" stroke="#8a6650" strokeWidth="1.6" />
      <circle cx="22" cy="9" r="4.5" fill={tone === "found" ? "#e98c6a" : "#7fae79"} />
    </svg>
  );
}
