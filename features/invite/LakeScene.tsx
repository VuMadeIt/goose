"use client";
import { motion, useReducedMotion } from "motion/react";
import lakeAnimated from "@/assets/world/lake-anim.webp";
import lakeStill from "@/assets/world/lake-still.webp";
import { AMBIENCE_CSS, Clouds } from "@/features/world/Ambience";
import { Goose } from "@/features/world/Goose";
import { FarIslands } from "@/features/world/LakeScene";

/**
 * The invite page's sunset lake (W1 art, used by J2's invite and forward pages): the same
 * watercolor plate and painted clouds as the main lake, with the goose swimming in carrying the
 * letter. Decorative only (aria-hidden); the page works the same with motion reduced.
 */
export function LakeScene({ arrived = true, onDock = false }: { arrived?: boolean; onDock?: boolean }) {
  const still = !!useReducedMotion();
  return (
    <svg aria-hidden="true" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
      <style>{AMBIENCE_CSS + ".lk-paused * , .lk-paused { animation-play-state: paused !important; }"}</style>
      <image href={still ? lakeStill.src : lakeAnimated.src} width="1600" height="900" preserveAspectRatio="none" />
      <FarIslands />
      <g className={still ? "lk-paused" : ""}>
        <Clouds />
      </g>

      {onDock ? (
        // waiting on the dock while a friend decides whether to pass it on
        <g transform="translate(360 708) scale(0.78)">
          <Goose mode="idle" standing carrying moving={false} reduced={still} />
        </g>
      ) : (
      /* the goose swims in with the letter */
      <motion.g
        initial={still ? false : { x: 1760, opacity: 0 }}
        animate={arrived ? { x: 1120, opacity: 1 } : undefined}
        transition={still ? { duration: 0 } : { x: { duration: 3.2, ease: "easeOut" }, opacity: { duration: 1.2 } }}
      >
        <g transform="translate(0 760) scale(-0.9 0.9)">
          <Goose mode="returning" standing={false} carrying moving={!still} reduced={still} />
        </g>
      </motion.g>
      )}
    </svg>
  );
}
