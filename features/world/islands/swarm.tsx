"use client";
/**
 * The research swarm on the islands (W1). Presentation only, driven by the workers' own
 * `discovery.worker.*` events (via scene state):
 *
 * - while a worker runs, little geese cross the bridge to its go-between and circle that
 *   friend's network; one pale islet rises per person it has looked at (up to 10);
 * - when it finishes, islets for the people it kept glow, the rest sink. Nothing about the
 *   sunk ones is shown or kept: they're anonymous shapes standing for a real count.
 *
 * The tag above each friend stays human ("Exploring James H's island…", "Found 2 here"): no tool
 * calls, profile counts or API numbers.
 */
import { keptIndexes, scoutSpots } from "./layout";

export type SwarmAnchor = {
  slot: number;
  x: number;
  y: number;
  r: number;
  status: "lit" | "done" | "failed";
  /** The go-between's name, as the worker reported it. */
  label: string;
  scanned: number;
  kept: number;
  /** Where the bridge to this go-between starts (your island's rim). */
  from: { x: number; y: number };
  to: { x: number; y: number };
};

export function SwarmLayer({ anchors, reduced }: { anchors: SwarmAnchor[]; reduced: boolean }) {
  return (
    <g aria-hidden="true">
      {anchors.map((a) => (
        <AnchorSwarm key={a.slot} a={a} reduced={reduced} />
      ))}
    </g>
  );
}

function AnchorSwarm({ a, reduced }: { a: SwarmAnchor; reduced: boolean }) {
  const spots = scoutSpots(a, a.scanned);
  const kept = keptIndexes(spots.length, a.kept);
  const finished = a.status !== "lit";
  const fan = scoutSpots(a, 5);
  const fanCenter = fan.length
    ? { x: fan.reduce((s, p) => s + p.x, 0) / fan.length, y: fan.reduce((s, p) => s + p.y, 0) / fan.length }
    : { x: a.x, y: a.y - a.r };
  const tag = swarmTag(a);

  return (
    <g>
      {spots.map((p, i) => {
        const isKept = kept.has(i);
        const state = !finished ? "sw-rise" : isKept ? "sw-keep" : reduced ? "sw-gone" : "sw-sink";
        return (
          <g key={i} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`}>
            <g className={reduced && state !== "sw-gone" ? "" : state} style={{ ["--d" as string]: `${(finished ? i * 0.12 : i * 0.18).toFixed(2)}s` }}>
              <Islet r={p.r} kept={finished && isKept} reduced={reduced} />
            </g>
          </g>
        );
      })}

      {!finished && !reduced && (
        <>
          {/* one goose shuttles across the bridge, two circle the friend's network */}
          <MiniGoose path={`M ${a.from.x} ${a.from.y - 18} L ${a.to.x} ${a.to.y - 18}`} dur={2.8} begin={0} shuttle />
          <MiniGoose path={ellipsePath(fanCenter.x, fanCenter.y - 40, 120, 42)} dur={5.5} begin={0} />
          <MiniGoose path={ellipsePath(fanCenter.x, fanCenter.y - 40, 120, 42)} dur={5.5} begin={-2.7} />
        </>
      )}

      {/* a small hanging board over the friend's roof; once results are in, the found islands speak for themselves */}
      {!(a.status === "done" && a.kept > 0) && (
        <g transform={`translate(${a.x.toFixed(1)} ${(a.y - a.r * 1.1 - 30).toFixed(1)})`}>
          <rect x={-tag.length * 3.7 - 14} y="-12.5" width={tag.length * 7.4 + 28} height="28" rx="5" fill="#6e4a33" />
          <rect x={-tag.length * 3.7 - 14} y="-15" width={tag.length * 7.4 + 28} height="28" rx="5" fill={a.status === "failed" ? "#d9c3bd" : "url(#is-wood)"} stroke="#7d5438" strokeWidth="1.2" />
          <text y="4" textAnchor="middle" fontSize="14" className="font-display" fill="#3f2a1c">
            {tag}
          </text>
        </g>
      )}
    </g>
  );
}

/** What a goose exploring a friend's island is up to, in plain words. */
export function swarmTag(a: Pick<SwarmAnchor, "status" | "label" | "kept">): string {
  if (a.status === "failed") return "Couldn't get in here";
  if (a.status === "lit") return a.label.startsWith("@") ? `Exploring ${a.label}'s friends…` : `Exploring ${a.label}'s island…`;
  return a.kept > 0 ? `Found ${a.kept} here` : "No one here this time";
}

function ellipsePath(cx: number, cy: number, rx: number, ry: number) {
  return `M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${rx * 2} 0 a ${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
}

/** A tiny islet standing for one person a worker looked at. No name, no details. */
function Islet({ r, kept, reduced }: { r: number; kept: boolean; reduced: boolean }) {
  return (
    <g>
      {kept && <ellipse className={reduced ? "" : "is-pulse"} cx="0" cy="4" rx={r * 2} ry={r * 1.1} fill="url(#is-halo)" />}
      <ellipse cx="2" cy={r * 0.55 + 4} rx={r * 1.1} ry={r * 0.45} fill="#2f5f6a" opacity="0.2" />
      <ellipse cx="0" cy={r * 0.35} rx={r} ry={r * 0.5} fill={kept ? "#b98b6a" : "#a79fbd"} />
      <ellipse cx="0" cy="0" rx={r} ry={r * 0.5} fill={kept ? "#f3dfc1" : "#e6deef"} />
      <ellipse cx="0" cy="-2" rx={r * 0.78} ry={r * 0.36} fill={kept ? "#9fc48d" : "#cfd9cf"} />
      {kept && (
        <g transform={`translate(${-r * 0.2} -4)`}>
          <rect x="-1.2" y="-10" width="2.4" height="10" fill="#8a6450" />
          <circle cy="-13" r="6" fill="#7fae7a" />
          <path d="M 9 -16 l 1.4 3 3 1.4 -3 1.4 -1.4 3 -1.4 -3 -3 -1.4 3 -1.4 Z" fill="#fff4c8" />
        </g>
      )}
    </g>
  );
}

/** A small white goose flying along a path (SVG animateMotion, so it works inside the panned group). */
function MiniGoose({ path, dur, begin, shuttle = false }: { path: string; dur: number; begin: number; shuttle?: boolean }) {
  return (
    <g>
      <g className="sw-bob">
        <ellipse cx="0" cy="0" rx="9" ry="5" fill="#fffdf8" stroke="#d8cfc2" strokeWidth="1" />
        <path d="M 6 -2 q 6 -4 7 -9" stroke="#fffdf8" strokeWidth="3.4" fill="none" strokeLinecap="round" />
        <circle cx="13" cy="-11" r="3" fill="#fffdf8" stroke="#d8cfc2" strokeWidth="0.8" />
        <path d="M 15.5 -11 l 4 1 -4 1.2 Z" fill="#f2a45c" />
        <path className="sw-flap" d="M -3 -2 q -4 -10 -12 -9 q 6 4 9 10 Z" fill="#f4efe6" stroke="#d8cfc2" strokeWidth="0.8" />
      </g>
      <animateMotion
        dur={`${dur}s`}
        begin={`${begin}s`}
        repeatCount="indefinite"
        path={path}
        {...(shuttle ? { keyPoints: "0;1;0", keyTimes: "0;0.5;1", calcMode: "linear" } : {})}
      />
    </g>
  );
}

export const SWARM_CSS = `
.sw-rise { animation: sw-rise .9s ease-out both; animation-delay: var(--d, 0s); transform-box: fill-box; transform-origin: center bottom; opacity: .85; }
.sw-sink { animation: sw-sink 1.8s ease-in forwards; animation-delay: calc(var(--d, 0s) + .3s); transform-box: fill-box; transform-origin: center bottom; }
.sw-keep { animation: sw-keep .8s ease-out both; animation-delay: var(--d, 0s); transform-box: fill-box; transform-origin: center bottom; }
.sw-gone { opacity: 0; }
.sw-bob { animation: sw-bob 1.1s ease-in-out infinite alternate; }
.sw-flap { animation: sw-flap .35s ease-in-out infinite alternate; transform-box: fill-box; transform-origin: right bottom; }
@keyframes sw-rise { from { opacity: 0; transform: translateY(16px) scale(.6); } to { opacity: .85; transform: none; } }
@keyframes sw-sink { 0% { opacity: .85; transform: none; } 30% { opacity: .8; transform: translateY(3px) rotate(-4deg); } 100% { opacity: 0; transform: translateY(22px) scaleY(.3); } }
@keyframes sw-keep { from { transform: scale(.85); } 60% { transform: scale(1.25); } to { transform: scale(1.15); } }
@keyframes sw-bob { from { transform: translateY(-2px); } to { transform: translateY(2px); } }
@keyframes sw-flap { from { transform: scaleY(1); } to { transform: scaleY(-.6); } }
`;
