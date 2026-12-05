"use client";
import { motion, useReducedMotion } from "motion/react";
import { Cloud, NATURE_CSS, NatureDefs, Sun, Tree } from "@/features/world/art/nature";
import { Goose } from "@/features/world/Goose";

/**
 * The invite page's sunset lake (W1 art, used by J2's invite and forward pages): the same clouds,
 * sun, trees and goose as the main lake, with the goose swimming in carrying the letter.
 * Decorative only (aria-hidden); the page works the same with motion reduced.
 */
export function LakeScene({ arrived = true }: { arrived?: boolean }) {
  const still = !!useReducedMotion();
  return (
    <svg aria-hidden="true" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
      <defs>
        <linearGradient id="inv-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B6AECF" />
          <stop offset="0.55" stopColor="#DDA7A9" />
          <stop offset="1" stopColor="#F2B99A" />
        </linearGradient>
        <linearGradient id="inv-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8db3b3" />
          <stop offset="0.4" stopColor="#78A9AD" />
          <stop offset="1" stopColor="#527C8D" />
        </linearGradient>
        <linearGradient id="inv-shore" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a9c99a" />
          <stop offset="1" stopColor="#7fa88a" />
        </linearGradient>
      </defs>
      <NatureDefs />
      <style>{NATURE_CSS + INVITE_CSS}</style>

      {/* sky, sun, clouds */}
      <rect width="1200" height="470" fill="url(#inv-sky)" />
      <g transform="translate(820 452)">
        <Sun r={50} reduced={still} />
      </g>
      <g className={still ? "" : "inv-drift"}>
        <g transform="translate(240 150) scale(0.9)">
          <Cloud w={240} seed={0.21} />
        </g>
        <g transform="translate(980 110) scale(0.7)">
          <Cloud w={220} seed={0.64} />
        </g>
        <g transform="translate(600 290)" opacity="0.5">
          <Cloud w={110} seed={0.83} />
        </g>
      </g>

      {/* far haze islands */}
      <path d="M 0 468 Q 110 440 240 462 Q 320 450 420 468 Z" fill="#b9a9c3" opacity="0.55" />
      <path d="M 980 470 Q 1080 446 1200 458 L 1200 472 Z" fill="#b9a9c3" opacity="0.5" />

      {/* water */}
      <rect y="466" width="1200" height="334" fill="url(#inv-water)" />
      <rect y="464" width="1200" height="4" fill="#fff1e2" opacity="0.55" />
      <g className={still ? "" : "inv-shimmer"}>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <rect key={i} x={820 - (64 - i * 5) + ((i * 37) % 23) - 11} y={478 + i * 22} width={(128 - i * 10) * (0.7 + ((i * 13) % 5) / 10)} height="3" rx="1.5" fill="#fff0dc" opacity={0.6 - i * 0.06} />
        ))}
      </g>

      {/* shore with trees, left */}
      <path d="M 0 600 Q 140 572 270 590 Q 340 600 370 626 Q 280 656 140 662 Q 60 666 0 664 Z" fill="#efe1c8" />
      <path d="M 0 588 Q 130 556 260 574 Q 320 584 344 604 Q 250 616 130 620 Q 50 624 0 622 Z" fill="url(#inv-shore)" />
      <g transform="translate(70 590)">
        <Tree s={0.95} seed={0.2} fruit reduced={still} />
      </g>
      <g transform="translate(170 584)">
        <Tree s={0.75} seed={0.6} kind="sage" reduced={still} delay={1} />
      </g>

      {/* dock */}
      <g>
        <rect x="250" y="626" width="270" height="14" rx="3" fill="#b88a68" />
        <path d="M 250 640 L 520 640" stroke="#8a6650" strokeWidth="4" />
        {[290, 380, 480].map((x) => (
          <rect key={x} x={x} y="640" width="11" height="54" fill="#8a6650" />
        ))}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path key={i} d={`M ${262 + i * 45} 627 L ${262 + i * 45} 639`} stroke="#9c7558" strokeWidth="1.5" />
        ))}
      </g>

      {/* the goose swims in with the letter */}
      <motion.g
        initial={still ? false : { x: 1340, opacity: 0 }}
        animate={arrived ? { x: 820, opacity: 1 } : undefined}
        transition={still ? { duration: 0 } : { x: { duration: 3.2, ease: "easeOut" }, opacity: { duration: 1.2 } }}
      >
        <g transform="translate(0 690) scale(-1 1)">
          <Goose mode="returning" standing={false} carrying moving={!still} reduced={still} />
        </g>
      </motion.g>
    </svg>
  );
}

const INVITE_CSS = `
.inv-drift { animation: inv-drift 18s ease-in-out infinite alternate; }
.inv-shimmer { animation: inv-shimmer 4s ease-in-out infinite alternate; }
@keyframes inv-drift { from { transform: translateX(-14px); } to { transform: translateX(14px); } }
@keyframes inv-shimmer { from { opacity: .65; } to { opacity: 1; } }
`;
