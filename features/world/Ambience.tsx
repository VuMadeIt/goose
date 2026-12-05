"use client";
import gull0 from "@/assets/world/gull-0.webp";
import gull1 from "@/assets/world/gull-1.webp";
import gull2 from "@/assets/world/gull-2.webp";
import { Cloud } from "./art/nature";
/**
 * Decorative life on the lake (W1): drifting clouds and a small flock that passes now and then.
 * Pure presentation: no state, no events. Paused with the rest of the scene when the tab is
 * hidden or reduced motion is on (`.lk-paused`).
 */

/** x, y, size, seconds per crossing, start offset (0..1 of the crossing). */
const CLOUDS: Array<[number, number, number, number, number]> = [
  [0, 110, 1.25, 150, 0.1],
  [0, 175, 0.85, 115, 0.55],
  [0, 70, 0.7, 180, 0.8],
  [0, 215, 1.0, 135, 0.3],
  [0, 140, 0.55, 95, 0.7],
];

/** Soft, bleeding edges + paper grain so the drifting clouds sit in the watercolor sky plate. */
function WatercolorCloudFilter() {
  return (
    <defs>
      <filter id="cloud-watercolor" x="-20%" y="-30%" width="140%" height="160%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="3" seed="11" result="warp" />
        <feDisplacementMap in="SourceGraphic" in2="warp" scale="26" xChannelSelector="R" yChannelSelector="G" result="wob" />
        <feGaussianBlur in="wob" stdDeviation="3.2" result="soft" />
        <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="5" result="grain" />
        <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0.62  0 0 0 0 0.5  0 0 0 0 0.6  0 0 0 0.22 0" result="grainTint" />
        <feComposite in="grainTint" in2="soft" operator="in" result="grainIn" />
        <feMerge>
          <feMergeNode in="soft" />
          <feMergeNode in="grainIn" />
        </feMerge>
      </filter>
    </defs>
  );
}

export function Clouds({ onPoke }: { onPoke?: () => void }) {
  return (
    <g filter="url(#cloud-watercolor)" opacity="0.78">
      <WatercolorCloudFilter />
      {CLOUDS.map(([, y, s, secs, offset], i) => (
        <g key={i} className="lk-cloud" style={{ animationDuration: `${secs}s`, animationDelay: `${-secs * offset}s` }}>
          <g transform={`translate(0 ${y}) scale(${s * 1.45} ${s * 0.72})`} onClick={onPoke} className="lk-poke">
            <g className="lk-puff">
              <Cloud w={240} seed={0.17 + i * 0.23} />
            </g>
          </g>
        </g>
      ))}
    </g>
  );
}

/** A loose V of five painted gulls (x, y, flap offset s, size), crossing the sky every ~40 s and off-screen in between. */
const BIRDS: Array<[number, number, number, number]> = [
  [0, 0, 0, 56],
  [-64, 26, 0.27, 48],
  [-72, -30, 0.52, 50],
  [-134, 48, 0.14, 42],
  [-142, -58, 0.4, 44],
];
const GULL = [gull0, gull1, gull2];

export function Flock({ onPoke }: { onPoke?: () => void }) {
  return (
    <g className="lk-flock">
      <g onClick={onPoke}>
        {/* generous invisible hit area so the flock is easy to tap */}
        <rect x="-175" y="-90" width="235" height="175" fill="transparent" />
        {BIRDS.map(([x, y, d, size], i) => (
          <g key={i} transform={`translate(${x} ${y})`}>
            {/* each gull glides up and down a little on its own, and cycles three painted wing frames */}
            <g className="lk-glide" style={{ animationDelay: `${-d * 7}s` }}>
              {GULL.map((g, f) => (
                <image key={f} href={g.src} x={-size / 2} y={-size / 2} width={size} height={size} className={`lk-f${f}`} style={{ animationDelay: `${-d}s` }} />
              ))}
            </g>
          </g>
        ))}
      </g>
    </g>
  );
}

export const AMBIENCE_CSS = `
.lk-cloud { animation-name: lk-cloud; animation-timing-function: linear; animation-iteration-count: infinite; }
.lk-flock { animation: lk-flock 42s linear infinite; animation-delay: -30s; }
.lk-f0 { opacity: 1; animation: lk-f0 .96s linear infinite; }
.lk-f1 { opacity: 0; animation: lk-f1 .96s linear infinite; }
.lk-f2 { opacity: 0; animation: lk-f2 .96s linear infinite; }
.lk-glide { animation: lk-glide 3.6s ease-in-out infinite alternate; }
.lk-puff { transition: transform .5s cubic-bezier(.3,1.6,.5,1); transform-box: fill-box; transform-origin: center; }
.lk-tap { animation: lk-tap 1.8s ease-out 1 forwards; transform-box: fill-box; transform-origin: center; }
.lk-hop { animation: lk-hop .55s cubic-bezier(.3,.7,.4,1) 1; }
.lk-bubble { animation: lk-bubble 1.3s ease-out 1 forwards; }
@keyframes lk-cloud { from { transform: translateX(-320px); } to { transform: translateX(1920px); } }
@keyframes lk-flock {
  0% { transform: translate(-160px, 230px) scale(.9); }
  20% { transform: translate(810px, 150px) scale(.8); }
  40% { transform: translate(1780px, 120px) scale(.7); }
  100% { transform: translate(1780px, 120px) scale(.7); }
}
@keyframes lk-f0 { 0%, 24.9% { opacity: 1; } 25%, 100% { opacity: 0; } }
@keyframes lk-f1 { 0%, 24.9% { opacity: 0; } 25%, 49.9% { opacity: 1; } 50%, 74.9% { opacity: 0; } 75%, 100% { opacity: 1; } }
@keyframes lk-f2 { 0%, 49.9% { opacity: 0; } 50%, 74.9% { opacity: 1; } 75%, 100% { opacity: 0; } }
@keyframes lk-glide { from { transform: translateY(-3px); } to { transform: translateY(3px); } }
@keyframes lk-tap { 0% { transform: scale(.3); opacity: .7; } 100% { transform: scale(2.6); opacity: 0; } }
@keyframes lk-hop { 0%,100% { transform: translateY(0); } 40% { transform: translateY(-22px); } 70% { transform: translateY(2px); } }
@keyframes lk-bubble { 0% { opacity: 0; transform: translateY(6px); } 15% { opacity: 1; transform: translateY(0); } 75% { opacity: 1; } 100% { opacity: 0; transform: translateY(-10px); } }
`;
