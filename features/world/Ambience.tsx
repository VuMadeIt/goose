"use client";
/**
 * Decorative life on the lake (W1): drifting clouds and a small flock that passes now and then.
 * Pure presentation: no state, no events. Paused with the rest of the scene when the tab is
 * hidden or reduced motion is on (`.lk-paused`).
 */

/** x, y, size, seconds per crossing, start offset (0..1 of the crossing). */
const CLOUDS: Array<[number, number, number, number, number]> = [
  [0, 150, 1.25, 150, 0.1],
  [0, 220, 0.85, 115, 0.55],
  [0, 110, 0.7, 180, 0.8],
  [0, 300, 1.0, 135, 0.3],
  [0, 260, 0.55, 95, 0.7],
];

export function Clouds({ onPoke }: { onPoke?: () => void }) {
  return (
    <g>
      {CLOUDS.map(([, y, s, secs, offset], i) => (
        <g key={i} className="lk-cloud" style={{ animationDuration: `${secs}s`, animationDelay: `${-secs * offset}s` }}>
          <g transform={`translate(0 ${y}) scale(${s})`} onClick={onPoke} className="lk-poke">
            <g className="lk-puff">
              <ellipse cx="0" cy="0" rx="120" ry="24" fill="#f6e2dc" opacity="0.75" />
              <circle cx="-40" cy="-14" r="30" fill="#f8e7e1" opacity="0.8" />
              <circle cx="10" cy="-24" r="38" fill="#fbeee8" opacity="0.85" />
              <circle cx="55" cy="-10" r="26" fill="#f6e0da" opacity="0.8" />
              <ellipse cx="0" cy="10" rx="110" ry="10" fill="#e9c9c6" opacity="0.45" />
            </g>
          </g>
        </g>
      ))}
    </g>
  );
}

/** A loose V of five geese, crossing the sky every ~40 s and off-screen in between. */
const BIRDS: Array<[number, number, number]> = [
  [0, 0, 0],
  [-34, 18, 0.12],
  [-34, -18, 0.2],
  [-68, 36, 0.3],
  [-68, -34, 0.08],
];

export function Flock({ onPoke }: { onPoke?: () => void }) {
  return (
    <g className="lk-flock">
      <g onClick={onPoke} className="lk-poke">
        {/* generous invisible hit area so the flock is easy to tap */}
        <rect x="-100" y="-60" width="130" height="120" fill="transparent" />
        {BIRDS.map(([x, y, d], i) => (
          <g key={i} transform={`translate(${x} ${y})`}>
            <path
              className="lk-flap"
              style={{ animationDelay: `${-d}s` }}
              d="M -11 0 Q -5 -6 0 0 Q 5 -6 11 0"
              stroke="#5e5a74"
              strokeWidth="2.4"
              fill="none"
              strokeLinecap="round"
              opacity="0.75"
            />
          </g>
        ))}
      </g>
    </g>
  );
}

export const AMBIENCE_CSS = `
.lk-cloud { animation-name: lk-cloud; animation-timing-function: linear; animation-iteration-count: infinite; }
.lk-flock { animation: lk-flock 42s linear infinite; animation-delay: -30s; }
.lk-flap { animation: lk-flap .55s ease-in-out infinite alternate; transform-box: fill-box; transform-origin: center; }
.lk-poke { cursor: pointer; }
.lk-puff { transition: transform .5s cubic-bezier(.3,1.6,.5,1); transform-box: fill-box; transform-origin: center; }
.lk-poke:hover .lk-puff { transform: scale(1.06); }
.lk-tap { animation: lk-tap 1.8s ease-out 1 forwards; transform-box: fill-box; transform-origin: center; }
.lk-hop { animation: lk-hop .55s cubic-bezier(.3,.7,.4,1) 1; }
.lk-bubble { animation: lk-bubble 1.3s ease-out 1 forwards; }
@keyframes lk-cloud { from { transform: translateX(-320px); } to { transform: translateX(1920px); } }
@keyframes lk-flock {
  0% { transform: translate(-160px, 230px) scale(.9); }
  40% { transform: translate(1780px, 120px) scale(.7); }
  100% { transform: translate(1780px, 120px) scale(.7); }
}
@keyframes lk-flap { from { transform: scaleY(1); } to { transform: scaleY(-.5); } }
@keyframes lk-tap { 0% { transform: scale(.2); opacity: .9; } 100% { transform: scale(2.6); opacity: 0; } }
@keyframes lk-hop { 0%,100% { transform: translateY(0); } 40% { transform: translateY(-22px); } 70% { transform: translateY(2px); } }
@keyframes lk-bubble { 0% { opacity: 0; transform: translateY(6px); } 15% { opacity: 1; transform: translateY(0); } 75% { opacity: 1; } 100% { opacity: 0; transform: translateY(-10px); } }
`;
