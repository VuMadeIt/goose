"use client";
/**
 * Painted goose rig (lab "goose-look" v1). Same layers and moves as the vector rig, but each
 * layer is a raster cut from one watercolor painting. Coordinates are painting pixels scaled by S;
 * local origin = waterline under the body, facing right.
 */
import { motion } from "motion/react";
import bodyImg from "@/assets/world/goose/goose-body.webp";
import headImg from "@/assets/world/goose/goose-head.webp";
import feetImg from "@/assets/world/goose/goose-feet.webp";
import wingImg from "@/assets/world/goose/goose-wing.webp";
import type { GooseMode } from "./sceneMachine";

type Props = { mode: GooseMode; standing: boolean; carrying: boolean; moving: boolean; reduced: boolean; glow?: boolean };

const S = 0.186;
const OX = 498; // body centre in painting px
const BELLY = 890; // belly bottom in painting px
const FOOT = 975; // sole in painting px
const ux = (px: number) => (px - OX) * S;
const uy = (py: number) => (py - BELLY) * S;

// Painting-px boxes of each cut (see goose-design/rig/cut.py).
const BODY = { x: 84, y: 290, w: 751, h: 610 };
const HEAD = { x: 517, y: 26, w: 397, h: 309 };
const FEET = { x: 215, y: 820, w: 512, h: 160 };
const WING = { x: 235, y: 547, w: 400, h: 216 };
const PIVOT = { x: 626, y: 305 }; // throat, where the head cut meets the neck
const SHOULDER = { x: 620, y: 600 };
const TIP = { x: 911, y: 215 };

const Piece = ({ href, b }: { href: string; b: { x: number; y: number; w: number; h: number } }) => (
  <image href={href} x={ux(b.x)} y={uy(b.y)} width={b.w * S} height={b.h * S} />
);

export function GoosePainted({ mode, standing, carrying, moving, reduced, glow = false }: Props) {
  const loop = (duration: number) => (reduced ? { duration: 0 } : { duration, repeat: Infinity, ease: "easeInOut" as const });

  const head =
    mode === "listening" ? { rotate: -8, y: 1 } :
    mode === "delivering" ? { rotate: 10, y: 3 } :
    mode === "idle" && !reduced ? { rotate: [0, 0, -5, -5, 0, 0], transition: { duration: 7, repeat: Infinity, times: [0, 0.45, 0.5, 0.7, 0.75, 1] } } :
    { rotate: 0, y: 0 };

  const waddle = standing && mode === "preparing" && !reduced;
  const celebrate = mode === "celebrating" && !reduced;
  const lift = standing ? (FOOT - BELLY) * -S + 2 : 3;

  return (
    <motion.g
      animate={celebrate ? { y: [0, -18, 0, -8, 0] } : standing ? { y: 0 } : { y: reduced ? 0 : [0, -2.5, 0] }}
      transition={celebrate ? { duration: 1.1 } : standing ? { duration: 0.3 } : loop(2.6)}
    >
      {standing ? (
        <ellipse cx="0" cy="2" rx="60" ry="8" fill="var(--lavender-haze)" opacity="0.45" />
      ) : (
        <ellipse cx="0" cy="-2" rx="74" ry="9" fill="var(--deep-water)" opacity="0.2" style={{ filter: "blur(3px)" }} />
      )}

      {!standing && moving && !reduced && (
        <motion.g animate={{ opacity: [0.2, 0.5, 0.2] }} transition={loop(1.6)} style={{ filter: "blur(1.5px)" }}>
          <path d="M -76 -2 Q -136 6 -196 22" stroke="var(--goose-cream)" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.8" />
          <path d="M -76 4 Q -131 18 -176 40" stroke="var(--goose-cream)" strokeWidth="2.5" fill="none" strokeLinecap="round" opacity="0.55" />
        </motion.g>
      )}

      {standing && (
        <motion.g
          animate={waddle ? { rotate: [-4, 4, -4] } : { rotate: 0 }}
          transition={waddle ? loop(0.5) : { duration: 0.2 }}
          style={{ transformBox: "view-box", originX: "0px", originY: "0px" }}
        >
          <g transform={`translate(0 ${lift})`}>
            <Piece href={feetImg.src} b={FEET} />
          </g>
        </motion.g>
      )}

      <g transform={`translate(0 ${lift})`}>
        <motion.g
          animate={mode === "idle" && !reduced ? { scaleY: [1, 1.02, 1] } : { scaleY: 1 }}
          transition={loop(3.4)}
          style={{ transformBox: "view-box", originX: "0px", originY: "0px" }}
        >
          <Piece href={bodyImg.src} b={BODY} />
          <motion.g
            animate={celebrate ? { rotate: [0, -18, 0, -12, 0] } : { rotate: 0 }}
            transition={{ duration: 1.1 }}
            style={{ transformBox: "view-box", originX: `${ux(SHOULDER.x)}px`, originY: `${uy(SHOULDER.y)}px` }}
          >
            <Piece href={wingImg.src} b={WING} />
          </motion.g>
          <motion.g animate={head} transition={{ duration: 0.5 }} style={{ transformBox: "view-box", originX: `${ux(PIVOT.x)}px`, originY: `${uy(PIVOT.y)}px` }}>
            <Piece href={headImg.src} b={HEAD} />
            {carrying && (
              <motion.g
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: reduced ? 0 : 0.4 }}
                style={{ transformBox: "view-box", originX: `${ux(TIP.x)}px`, originY: `${uy(TIP.y)}px` }}
              >
                <g transform={`translate(${ux(TIP.x) - 8} ${uy(TIP.y) + 2}) rotate(14)`}>
                  {glow && <circle className={reduced ? "" : "lk-pulse"} cx="15" cy="1" r="46" fill="url(#lk-glow)" aria-hidden="true" />}
                  <rect x="0" y="-9" width="30" height="20" rx="2.5" fill="#fffaf0" stroke="#d9c7b5" strokeWidth="1.2" />
                  <path d="M 1 -8 L 15 3 L 29 -8" stroke="var(--dusty-rose)" strokeWidth="1.6" fill="none" />
                </g>
              </motion.g>
            )}
          </motion.g>
        </motion.g>

      </g>
    </motion.g>
  );
}
