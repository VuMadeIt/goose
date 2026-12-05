"use client";
/**
 * Original goose rig (W1). Separate body, wing, neck, head, bill, feet and envelope layers
 * so simple transforms give it personality. Local origin = waterline under the body; faces right,
 * lit by a low sun from the right (peach rim light, lavender shadow).
 */
import { motion } from "motion/react";
import type { GooseMode } from "./sceneMachine";

type Props = { mode: GooseMode; standing: boolean; carrying: boolean; moving: boolean; reduced: boolean; glow?: boolean };

const CREAM = "var(--goose-cream)";
const SHADE = "#e4dae0";
const BILL = "var(--goose-bill)";
const INK = "var(--ui-ink)";
const RIM = "var(--sunset-apricot)";
const SHADOW = "var(--lavender-haze)";

export function Goose({ mode, standing, carrying, moving, reduced, glow = false }: Props) {
  const loop = (duration: number) => (reduced ? { duration: 0 } : { duration, repeat: Infinity, ease: "easeInOut" as const });

  // Head: idle glances, listening tilt, delivering looks down at the letter.
  const head =
    mode === "listening" ? { rotate: -14, y: 2 } :
    mode === "delivering" ? { rotate: 16, y: 6 } :
    mode === "idle" && !reduced ? { rotate: [0, 0, -8, -8, 0, 0], transition: { duration: 7, repeat: Infinity, times: [0, 0.45, 0.5, 0.7, 0.75, 1] } } :
    { rotate: 0, y: 0 };

  const waddle = standing && mode === "preparing" && !reduced;
  const celebrate = mode === "celebrating" && !reduced;

  return (
    <motion.g
      filter="url(#goose-watercolor)"
      animate={celebrate ? { y: [0, -18, 0, -8, 0] } : standing ? { y: 0 } : { y: reduced ? 0 : [0, -2.5, 0] }}
      transition={celebrate ? { duration: 1.1 } : standing ? { duration: 0.3 } : loop(2.6)}
    >
      <WatercolorFilter />
      {/* contact shadow / water ring */}
      {standing ? (
        <ellipse cx="4" cy="2" rx="52" ry="8" fill={SHADOW} opacity="0.45" />
      ) : (
        <ellipse cx="0" cy="-2" rx="66" ry="9" fill="var(--deep-water)" opacity="0.2" style={{ filter: "blur(3px)" }} />
      )}

      {/* wake while swimming */}
      {!standing && moving && !reduced && (
        <motion.g animate={{ opacity: [0.2, 0.5, 0.2] }} transition={loop(1.6)} style={{ filter: "blur(1.5px)" }}>
          <path d="M -70 -2 Q -130 6 -190 22" stroke="var(--goose-cream)" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.8" />
          <path d="M -70 4 Q -125 18 -170 40" stroke="var(--goose-cream)" strokeWidth="2.5" fill="none" strokeLinecap="round" opacity="0.55" />
        </motion.g>
      )}

      {/* feet (standing only) */}
      {standing && (
        <motion.g animate={waddle ? { rotate: [-4, 4, -4] } : { rotate: 0 }} transition={waddle ? loop(0.5) : { duration: 0.2 }} style={{ originX: "0px", originY: "0px" }}>
          <path d="M -12 -14 L -14 0 L -26 2 L -10 3 Z" fill={BILL} />
          <path d="M 14 -14 L 12 0 L 0 2 L 18 3 Z" fill={BILL} />
          <path d="M -12 -18 L -12 -2 M 14 -18 L 13 -2" stroke={BILL} strokeWidth="4" strokeLinecap="round" />
        </motion.g>
      )}

      <g transform={standing ? "translate(0 -16)" : "translate(0 6)"}>
        {/* body, breathing */}
        <motion.g animate={mode === "idle" && !reduced ? { scaleY: [1, 1.025, 1] } : { scaleY: 1 }} transition={loop(3.4)} style={{ originX: "0px", originY: "-10px" }}>
          <path
            d="M -64 -52 Q -84 -76 -54 -66 Q -22 -90 30 -80 Q 66 -70 62 -42 Q 58 -12 10 -8 Q -42 -6 -60 -30 Q -66 -40 -64 -52 Z"
            fill={CREAM}
          />
          {/* lavender shadow underside */}
          <path d="M -58 -30 Q -40 -8 10 -8 Q 50 -10 60 -34 Q 40 -20 0 -20 Q -36 -20 -58 -30 Z" fill={SHADOW} opacity="0.4" />
          {/* peach rim light from the low sun (right) */}
          <path d="M 34 -78 Q 64 -70 62 -42" stroke={RIM} strokeWidth="3.5" fill="none" strokeLinecap="round" opacity="0.85" />
          {/* wing */}
          <motion.path
            d="M -46 -58 Q -10 -76 30 -60 Q 18 -36 -22 -34 Q -46 -36 -56 -48 Z"
            fill={SHADE}
            animate={celebrate ? { rotate: [0, -16, 0, -10, 0] } : { rotate: 0 }}
            transition={{ duration: 1.1 }}
            style={{ originX: "30px", originY: "-60px" }}
          />
          <path d="M -40 -50 Q -14 -60 14 -52" stroke="#d8ccc8" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </motion.g>

        {/* neck + head */}
        <motion.g animate={head} transition={{ duration: 0.5 }} style={{ originX: "34px", originY: "-66px" }}>
          <path d="M 32 -64 C 50 -92 28 -112 50 -136" stroke={CREAM} strokeWidth="23" fill="none" strokeLinecap="round" />
          <path d="M 44 -70 C 58 -94 38 -112 58 -134" stroke={RIM} strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.7" />
          <circle cx="54" cy="-140" r="16" fill={CREAM} />
          <path d="M 60 -154 A 16 16 0 0 1 70 -140" stroke={RIM} strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.8" />
          <circle cx="60" cy="-144" r="2.8" fill={INK} />
          <circle cx="60.8" cy="-145" r="0.9" fill="#fff" />
          <path d="M 66 -143 Q 82 -142 92 -136 Q 80 -131 66 -131 Z" fill={BILL} />
          <path d="M 67 -136 Q 80 -136 90 -136" stroke="#c9833f" strokeWidth="1.2" fill="none" opacity="0.7" />

          {/* envelope in beak */}
          {carrying && (
            <motion.g initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: reduced ? 0 : 0.4 }} style={{ originX: "92px", originY: "-134px" }}>
              <g transform="translate(84 -134) rotate(14)">
                {/* the glow lives with the letter so it stays centred as the head moves */}
                {glow && <circle className={reduced ? "" : "lk-pulse"} cx="15" cy="1" r="46" fill="url(#lk-glow)" aria-hidden="true" />}
                <rect x="0" y="-9" width="30" height="20" rx="2.5" fill="#fffaf0" stroke="#d9c7b5" strokeWidth="1.2" />
                <path d="M 1 -8 L 15 3 L 29 -8" stroke="var(--dusty-rose)" strokeWidth="1.6" fill="none" />
              </g>
            </motion.g>
          )}
        </motion.g>
      </g>
    </motion.g>
  );
}

/** Paints the vector rig like the watercolor lake: wobbly edges, paper grain, pigment pooling at the rim. */
function WatercolorFilter() {
  return (
    <defs>
      <filter id="goose-watercolor" x="-25%" y="-25%" width="150%" height="150%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3" result="warp" />
        <feDisplacementMap in="SourceGraphic" in2="warp" scale="5" xChannelSelector="R" yChannelSelector="G" result="wob" />
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="8" result="grain" />
        <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.38  0 0 0 0 0.45  0 0 0 0.16 0" result="grainTint" />
        <feComposite in="grainTint" in2="wob" operator="in" result="grainIn" />
        <feMorphology in="wob" operator="erode" radius="1.8" result="inner" />
        <feComposite in="wob" in2="inner" operator="out" result="edge" />
        <feColorMatrix in="edge" type="matrix" values="0.72 0 0 0 0  0 0.68 0 0 0  0 0 0.82 0 0  0 0 0 0.55 0" result="edgeDark" />
        <feMerge>
          <feMergeNode in="wob" />
          <feMergeNode in="grainIn" />
          <feMergeNode in="edgeDark" />
        </feMerge>
      </filter>
    </defs>
  );
}
