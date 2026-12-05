"use client";
import { motion, useReducedMotion } from "motion/react";

/**
 * Placeholder sunset lake for the invite page, built from the spec §4 palette.
 * Decorative only (aria-hidden). Wajeeh's shared scene and goose rig replace it.
 */
export function LakeScene({ arrived = true }: { arrived?: boolean }) {
  const still = useReducedMotion();
  return (
    <svg aria-hidden="true" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
      <defs>
        <linearGradient id="inv-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B6AECF" />
          <stop offset="0.55" stopColor="#DDA7A9" />
          <stop offset="1" stopColor="#F2B99A" />
        </linearGradient>
        <linearGradient id="inv-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#78A9AD" />
          <stop offset="1" stopColor="#527C8D" />
        </linearGradient>
        <radialGradient id="inv-sun" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#F6F0E3" stopOpacity="0.9" />
          <stop offset="1" stopColor="#F6F0E3" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1200" height="470" fill="url(#inv-sky)" />
      <circle cx="820" cy="455" r="120" fill="url(#inv-sun)" />
      <rect y="460" width="1200" height="340" fill="url(#inv-water)" />
      <ellipse cx="220" cy="466" rx="200" ry="22" fill="#A3B99A" opacity="0.55" />
      <ellipse cx="1040" cy="464" rx="150" ry="16" fill="#A3B99A" opacity="0.45" />
      <ellipse cx="560" cy="468" rx="90" ry="9" fill="#B6AECF" opacity="0.6" />
      <rect x="790" y="470" width="60" height="260" fill="#F6F0E3" opacity="0.14" />
      {/* dock */}
      <g fill="#8a6f5a" opacity="0.85">
        <rect x="80" y="610" width="260" height="14" rx="3" />
        <rect x="100" y="620" width="10" height="60" />
        <rect x="300" y="620" width="10" height="60" />
      </g>
      <g transform="translate(260 40)">
      <motion.g
        initial={still ? false : { x: 420, opacity: 0 }}
        animate={arrived ? { x: 0, opacity: 1, y: still ? 0 : [0, -5, 0] } : undefined}
        transition={still ? { duration: 0 } : { x: { duration: 3.2, ease: "easeOut" }, opacity: { duration: 1.2 }, y: { duration: 4, repeat: Infinity, ease: "easeInOut", delay: 3.2 } }}
      >
        <ellipse cx="560" cy="668" rx="86" ry="10" fill="#34464A" opacity="0.15" />
        <path d="M486 645 Q486 600 556 600 Q626 600 630 643 Q594 670 520 666 Z" fill="#F6F0E3" />
        <path d="M600 615 Q610 545 588 522 Q578 508 592 500 Q614 496 618 518 Q624 562 620 616 Z" fill="#F6F0E3" />
        <path d="M614 508 L644 515 L614 523 Z" fill="#E5A05E" />
        <circle cx="603" cy="510" r="3" fill="#34464A" />
        <g transform="rotate(-10 660 538)">
          <rect x="636" y="526" width="46" height="30" rx="3" fill="#F6F0E3" stroke="#DDA7A9" strokeWidth="2" />
          <path d="M636 528 L659 544 L682 528" fill="none" stroke="#DDA7A9" strokeWidth="2" />
        </g>
        <path d="M430 660 q40 -8 80 0 M400 676 q60 -10 120 0" stroke="#F6F0E3" strokeWidth="2" fill="none" opacity="0.5" />
      </motion.g>
      </g>
    </svg>
  );
}
