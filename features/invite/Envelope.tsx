"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

/** The envelope reveal: flap lifts, letter slides up. Content is plain accessible HTML. */
export function Envelope({ open, children }: { open: boolean; children: React.ReactNode }) {
  const still = useReducedMotion();
  return (
    <div className="relative mx-auto w-full max-w-md" style={{ perspective: 800 }}>
      <AnimatePresence initial={false}>
        {!open && (
          <motion.div
            key="closed"
            exit={still ? { opacity: 0 } : { opacity: 0, y: 20 }}
            transition={{ duration: still ? 0 : 0.4 }}
            aria-hidden="true"
            className="relative mx-auto h-40 w-64 rounded-md bg-goose-cream shadow-lg ring-1 ring-dusty-rose/50"
          >
            <motion.div
              className="absolute inset-x-0 top-0 h-24 origin-top"
              style={{ clipPath: "polygon(0 0, 100% 0, 50% 100%)", background: "#efe6d4" }}
            />
            <div className="absolute left-1/2 top-[5.2rem] h-5 w-5 -translate-x-1/2 rounded-full bg-goose-bill/80" />
          </motion.div>
        )}
      </AnimatePresence>
      {open && (
        <motion.div
          initial={still ? false : { opacity: 0, y: 30, rotateX: -12 }}
          animate={{ opacity: 1, y: 0, rotateX: 0 }}
          transition={{ duration: still ? 0 : 0.7, ease: "easeOut" }}
          className="rounded-xl bg-goose-cream/95 p-6 text-left shadow-xl ring-1 ring-dusty-rose/40"
        >
          {children}
        </motion.div>
      )}
    </div>
  );
}
