"use client";
/**
 * Friend islands (W1): you, your friends as islands joined by wooden bridges, and the people your
 * latest search found as misty islands on a rope line behind the friend they're reached through.
 * Drag to look around, scroll or pinch-zoom with the buttons, tap an island to see what they share.
 *
 * Data: /api/goose/islands (you + accepted friends, shared interests only) and the sender's own
 * DiscoveryResult. Research glow follows real `discovery.*` events via the scene state.
 */
import { useEffect, useRef, useState } from "react";
import type { Candidate } from "@/shared/contracts";
import { AMBIENCE_CSS, Clouds } from "../Ambience";
import { Goose } from "../Goose";
import type { Island as ResearchIsland } from "../sceneMachine";
import { BridgeArt, Island, IslandDefs, ISLAND_CSS, rng } from "./art";
import { MatchResearchPanel } from "./MatchResearchPanel";
import { bounds, layoutIslands, mutualSpots, scoutSpots, SQUASH, type IslandSpot, type Person } from "./layout";
import { SWARM_CSS, SwarmLayer, type SwarmAnchor } from "./swarm";

type IslandsData = { me: Person; friends: Person[] };

type Props = {
  found: Candidate[];
  /** The discovery run the found people came from (for "Research this match"). */
  foundRunId?: string | null;
  /** What the sender is looking for, to focus the research. */
  goal?: string | null;
  research: ResearchIsland[];
  /** The discovery run `research` belongs to (the swarm clears once that run's results are in). */
  researchRunId?: string | null;
  reduced: boolean;
  refreshKey?: number;
  onOpenFriends?: () => void;
};

const VIEW = { w: 1600, h: 900 };

/** How long the keep/sink animation plays after a search's results land, before the swarm clears. */
const SWARM_LINGER_MS = 3200;

export function IslandsScene({ found, foundRunId = null, goal = null, research, researchRunId = null, reduced, refreshKey = 0, onOpenFriends }: Props) {
  const [data, setData] = useState<IslandsData | null>(null);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [cam, setCam] = useState({ x: 0, y: 0, z: 1 });
  const [hidden, setHidden] = useState(false);
  const drag = useRef<{ px: number; py: number; cx: number; cy: number; moved: boolean } | null>(null);
  /** True right after a drag, so the click that ends it doesn't select an island. */
  const justDragged = useRef(false);
  const [dragging, setDragging] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/goose/islands", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: IslandsData) => live && setData(d))
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Which go-between each research worker went through: a friend island, or (Instagram mutuals,
  // anyone not on Goose yet) an island of their own for this search.
  const friendKeyFor = (label: string | null) => {
    if (!data || !label) return null;
    const l = label.toLowerCase();
    const f = data.friends.find((p) => l === p.displayName.toLowerCase()) ?? data.friends.find((p) => l.includes(p.displayName.toLowerCase().split(" ")[0]!));
    return f ? `p:${f.id}` : null;
  };
  const active = research.filter((r) => r.status !== "dim" && !!r.label);
  const mutualKey = active.filter((r) => !friendKeyFor(r.label)).map((r) => `${r.slot}:${r.label}`).join("|");

  const { islands, bridges } = buildArchipelago(data, found, mutualKey);
  const byKey = new Map(islands.map((i) => [i.key, i]));
  const anchorKey = (r: ResearchIsland) => friendKeyFor(r.label) ?? `m:${r.slot}`;

  // The swarm shows while a search runs and briefly after its results land (keep/sink plays out).
  const [settledRun, setSettledRun] = useState<string | null>(null);
  const resultsIn = !!researchRunId && foundRunId === researchRunId;
  useEffect(() => {
    if (!resultsIn) return;
    const t = setTimeout(() => setSettledRun(researchRunId), SWARM_LINGER_MS);
    return () => clearTimeout(t);
  }, [resultsIn, researchRunId]);
  const me = data ? byKey.get(`p:${data.me.id}`) : undefined;
  const anchors: SwarmAnchor[] =
    me && researchRunId !== settledRun
      ? active.flatMap((r) => {
          const A = byKey.get(anchorKey(r));
          if (!A) return [];
          return [{ slot: r.slot, x: A.x, y: A.y, r: A.r, status: r.status as SwarmAnchor["status"], scanned: r.scanned, kept: r.kept, from: edge(me, A), to: edge(A, me) }];
        })
      : [];

  // Fit the camera whenever the set of islands changes.
  // Room is kept for a full fan of scout islets around each go-between, so the camera doesn't jump as they appear.
  const anchorFit = anchors.map((a) => `${a.slot}@${Math.round(a.x)},${Math.round(a.y)}`).join("|");
  const fitKey = islands.map((i) => i.key).join("|") + "#" + anchorFit;
  useEffect(() => {
    if (!islands.length) return;
    const scouts = anchors.flatMap((a) => scoutSpots(a, 10)).map((p) => ({ ...p, key: "", kind: "found" as const, label: "", interests: [], seed: 0 }));
    const b = bounds([...islands, ...scouts]);
    // Keep the archipelago between the horizon (y≈230) and the composer (bottom ~110px).
    const z = Math.max(0.42, Math.min(1.05, (VIEW.w - 160) / (b.maxX - b.minX), (VIEW.h - 380) / (b.maxY - b.minY + 70)));
    const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
    const t = setTimeout(() => setCam({ x: VIEW.w / 2 - cx * z, y: 525 - cy * z, z }), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  const researching = (s: IslandSpot) => active.some((r) => r.status === "lit" && anchorKey(r) === s.key);
  const anyResearch = research.some((r) => r.status === "lit");

  const toScene = (clientX: number, clientY: number) => {
    const ctm = svgRef.current?.getScreenCTM();
    return ctm ? new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse()) : { x: clientX, y: clientY };
  };

  const zoomBy = (k: number) =>
    setCam((c) => {
      const z = Math.max(0.45, Math.min(1.6, c.z * k));
      const cx = VIEW.w / 2, cy = 525; // zoom around the middle of the view
      return { z, x: cx - ((cx - c.x) * z) / c.z, y: cy - ((cy - c.y) * z) / c.z };
    });

  const sel = selected ? byKey.get(selected) ?? null : null;
  const ordered = [...islands].sort((a, b) => a.y - b.y);

  return (
    <div className="absolute inset-0">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW.w} ${VIEW.h}`}
        preserveAspectRatio="xMidYMid slice"
        className={`absolute inset-0 size-full touch-none select-none ${dragging ? "cursor-grabbing" : "cursor-grab"} ${hidden || reduced ? "is-paused lk-paused" : ""}`}
        role="img"
        aria-label={`Your islands: you${data ? ` and ${data.friends.length} ${data.friends.length === 1 ? "friend" : "friends"}` : ""}${found.length ? `, plus ${found.length} ${found.length === 1 ? "person" : "people"} Goose found` : ""}.`}
        onPointerDown={(e) => {
          const p = toScene(e.clientX, e.clientY);
          drag.current = { px: p.x, py: p.y, cx: cam.x, cy: cam.y, moved: false };
          justDragged.current = false;
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const p = toScene(e.clientX, e.clientY);
          if (!d.moved && Math.hypot(p.x - d.px, p.y - d.py) > 4) {
            d.moved = true;
            setDragging(true);
            // Capture only once it's really a drag, so taps still reach the islands.
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
          }
          if (d.moved) setCam((c) => ({ ...c, x: d.cx + (p.x - d.px), y: d.cy + (p.y - d.py) }));
        }}
        onPointerLeave={() => {
          if (drag.current && !drag.current.moved) drag.current = null;
        }}
        onPointerUp={() => {
          justDragged.current = !!drag.current?.moved;
          drag.current = null;
          setDragging(false);
        }}
        onWheel={(e) => zoomBy(e.deltaY > 0 ? 0.92 : 1.08)}
      >
        <IslandDefs />
        <style>{ISLAND_CSS + AMBIENCE_CSS + SWARM_CSS}</style>

        {/* sky band and sun on the horizon (does not pan: it's far away) */}
        <g aria-hidden="true">
          <rect width={VIEW.w} height="230" fill="url(#is-sky)" />
          <circle cx="1210" cy="226" r="230" fill="url(#is-sun)" />
          <circle cx="1210" cy="230" r="46" fill="#fff4e4" opacity="0.95" />
          <path d="M 0 222 Q 140 200 300 216 Q 380 206 470 222 Z" fill="#b9a9c3" opacity="0.6" />
          <path d="M 1380 224 Q 1470 204 1600 214 L 1600 226 Z" fill="#b9a9c3" opacity="0.55" />
          <rect y="226" width={VIEW.w} height={VIEW.h - 226} fill="url(#is-sea)" />
          <rect y="224" width={VIEW.w} height="4" fill="#fff1e2" opacity="0.6" />
          {/* sun path on the water */}
          {Array.from({ length: 10 }, (_, i) => (
            <rect key={i} className="is-wave" style={{ animationDelay: `${-i * 0.7}s` }} x={1210 - (60 - i * 3)} y={238 + i * 20} width={120 - i * 8} height="3" rx="1.5" fill="#fff0dc" opacity={0.6 - i * 0.05} />
          ))}
          <g transform="translate(0 -70)">
            <clipPath id="is-skyclip">
              <rect width={VIEW.w} height="290" />
            </clipPath>
            <g clipPath="url(#is-skyclip)">
              <Clouds />
            </g>
          </g>
          <Sea reduced={reduced} />
        </g>

        {/* the archipelago (pans and zooms) */}
        <g transform={`translate(${cam.x.toFixed(1)} ${cam.y.toFixed(1)}) scale(${cam.z.toFixed(3)})`}>
          <g aria-hidden="true">
            {bridges.map((b) => {
              const A = byKey.get(b.from), B = byKey.get(b.to);
              if (!A || !B) return null;
              return <BridgeArt key={b.key} a={edge(A, B)} b={edge(B, A)} kind={b.kind} reduced={reduced} active={selected === b.to || selected === b.from} />;
            })}
          </g>
          {ordered.map((s) => (
            <g
              key={s.key}
              transform={`translate(${s.x.toFixed(1)} ${s.y.toFixed(1)})`}
              className="cursor-pointer"
              onClick={() => {
                if (justDragged.current) return;
                setSelected((k) => (k === s.key ? null : s.key));
              }}
              aria-hidden="true"
            >
              <Island spot={s} selected={selected === s.key} researching={researching(s)} reduced={reduced}>
                {s.kind === "me" && (
                  <g transform={`translate(${s.r * 0.42} ${s.r * SQUASH * 0.15}) scale(0.4)`}>
                    <Goose mode={anyResearch ? "listening" : "idle"} standing carrying={false} moving={false} reduced={reduced} />
                  </g>
                )}
              </Island>
            </g>
          ))}
          <SwarmLayer anchors={anchors} reduced={reduced} />
        </g>
      </svg>

      {/* camera controls */}
      <div className="pointer-events-auto absolute bottom-24 right-4 flex flex-col overflow-hidden rounded-2xl border border-white/70 bg-white/80 shadow-md backdrop-blur-sm">
        <button type="button" onClick={() => zoomBy(1.15)} className="px-3 py-1.5 text-lg leading-none text-ui-ink hover:bg-white" aria-label="Zoom in">+</button>
        <button type="button" onClick={() => zoomBy(1 / 1.15)} className="border-t border-ui-muted/15 px-3 py-1.5 text-lg leading-none text-ui-ink hover:bg-white" aria-label="Zoom out">−</button>
      </div>

      {/* legend */}
      <div className="pointer-events-none absolute bottom-24 left-4 hidden rounded-2xl border border-white/60 bg-white/70 px-3 py-2 text-xs text-ui-ink shadow-sm backdrop-blur-sm sm:block">
        <p className="flex items-center gap-2"><span className="inline-block h-1.5 w-6 rounded bg-[#c69a78]" /> Bridge: you&apos;re friends</p>
        {islands.some((i) => i.kind === "mutual") && (
          <p className="mt-1 flex items-center gap-2"><span className="inline-block h-1 w-6 rounded bg-[#e2c3a0]" /> Footbridge: someone you know off Goose</p>
        )}
        <p className="mt-1 flex items-center gap-2"><span className="inline-block w-6 border-t-2 border-dotted border-[#f2b99a]" /> Rope: someone Goose found</p>
        {anchors.length > 0 && (
          <p className="mt-1 flex items-center gap-2"><span className="inline-block size-2 rounded-full bg-[#cfd9cf] ring-1 ring-[#a79fbd]" /> Islet: someone checked. Matches stay, the rest sink and aren&apos;t kept</p>
        )}
      </div>

      {/* accessible list + details for the selected island */}
      <IslandCard spot={sel} byKey={byKey} runId={foundRunId} goal={goal} onClose={() => setSelected(null)} />
      {data && data.friends.length === 0 && !sel && !islands.some((i) => i.kind === "mutual") && (
        <div className="pointer-events-auto absolute left-1/2 top-20 w-[min(26rem,90%)] -translate-x-1/2 rounded-2xl border border-white/70 bg-white/85 px-4 py-3 text-center text-sm text-ui-ink shadow-md backdrop-blur-md">
          <p className="font-medium">Your island is a little lonely.</p>
          <p className="mt-1 text-ui-muted">Bridges appear when friends accept your invite.</p>
          {onOpenFriends && (
            <button type="button" onClick={onOpenFriends} className="mt-2 rounded-full bg-deep-water px-3 py-1 text-xs font-medium text-white">
              Invite a friend
            </button>
          )}
        </div>
      )}
      {error && <p className="absolute left-1/2 top-20 -translate-x-1/2 rounded-full bg-white/85 px-3 py-1 text-sm text-ui-ink">Couldn&apos;t load your islands.</p>}
      <ul className="sr-only">
        {islands.map((s) => (
          <li key={s.key}>
            <button type="button" onClick={() => setSelected(s.key)}>
              {describe(s, byKey)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function buildArchipelago(data: IslandsData | null, found: Candidate[], mutualKey: string) {
  if (!data) return { islands: [] as IslandSpot[], bridges: [] as ReturnType<typeof layoutIslands>["bridges"] };
  const base = layoutIslands(data.me, data.friends, found);
  const mutuals = mutualKey ? mutualKey.split("|").map((k) => ({ slot: Number(k.split(":")[0]), label: k.slice(k.indexOf(":") + 1) })) : [];
  const m = mutualSpots(`p:${data.me.id}`, mutuals, data.friends.length);
  return { islands: [...base.islands, ...m.islands], bridges: [...m.bridges, ...base.bridges] };
}

/** Point on island A's rim facing island B (where a bridge lands). */
function edge(A: IslandSpot, B: IslandSpot) {
  const dx = B.x - A.x, dy = B.y - A.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const rx = A.r * 0.9, ry = A.r * SQUASH * 1.0;
  const t = 1 / Math.sqrt((ux / rx) ** 2 + (uy / ry) ** 2);
  return { x: A.x + ux * t, y: A.y + uy * t - 2 };
}

function describe(s: IslandSpot, byKey: Map<string, IslandSpot>) {
  if (s.kind === "me") return `Your island${s.interests.length ? `: ${s.interests.join(", ")}` : ""}`;
  if (s.kind === "friend") return `${s.label}, your friend${s.interests.length ? `, into ${s.interests.join(", ")}` : ""}`;
  if (s.kind === "mutual") return `${s.label}, someone you know off Goose. Goose looked through their network for this search`;
  const via = s.via ? byKey.get(s.via)?.label : null;
  return `${s.label}, found by Goose${via ? ` through ${via}` : ""}`;
}

function IslandCard({ spot, byKey, runId, goal, onClose }: { spot: IslandSpot | null; byKey: Map<string, IslandSpot>; runId: string | null; goal: string | null; onClose: () => void }) {
  if (!spot) return null;
  const via = spot.via ? byKey.get(spot.via)?.label : null;
  const kindLine =
    spot.kind === "me" ? "Your island" : spot.kind === "friend" ? "Friend · bridge built" : spot.kind === "mutual" ? "You know them off Goose" : `Found by Goose${via ? ` · through ${via}` : ""}`;
  return (
    <section
      aria-label="Island details"
      className="pointer-events-auto absolute left-4 top-16 w-[min(20rem,calc(100%-2rem))] rounded-2xl border border-white/70 bg-[#fffaf2]/90 p-4 text-ui-ink shadow-lg backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-ui-muted">{kindLine}</p>
          <h2 className="text-base font-semibold">{spot.label}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-full px-2 text-ui-muted hover:text-ui-ink">×</button>
      </div>
      {spot.interests.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {spot.interests.map((t) => (
            <li key={t} className="rounded-full bg-sage-grass/40 px-2.5 py-0.5 text-xs">{t}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-ui-muted">{spot.kind === "found" ? "Not enough shared yet to say more." : "No interests shared yet."}</p>
      )}
      {spot.kind === "found" && (
        <>
          {spot.explanation && <p className="mt-2 text-xs text-ui-muted">{spot.explanation}</p>}
          <p className="mt-2 text-xs">
            {spot.forwarded ? `Only ${via ?? "your friend"} can pass your message on.` : "Goose can carry your message here."} You&apos;re only connected if they reply.
          </p>
          {runId && <MatchResearchPanel key={spot.key} runId={runId} candidateRowId={spot.key.replace(/^c:/, "")} goal={goal} />}
        </>
      )}
    </section>
  );
}

/** Gentle wave marks and sparkles across the sea. Fixed positions so it never flickers. */
function Sea({ reduced }: { reduced: boolean }) {
  const rand = rng(0.4242);
  const waves = Array.from({ length: 26 }, () => ({ x: rand() * 1600, y: 280 + rand() * 600, w: 18 + rand() * 26, d: rand() * 7 }));
  const sparkles = Array.from({ length: 18 }, () => ({ x: rand() * 1600, y: 260 + rand() * 640, d: rand() * 3.2 }));
  return (
    <g>
      {waves.map((w, i) => (
        <path
          key={i}
          className={reduced ? "" : "is-wave"}
          style={{ animationDelay: `${-w.d}s` }}
          d={`M ${w.x} ${w.y} q ${w.w / 4} -5 ${w.w / 2} 0 t ${w.w / 2} 0`}
          stroke="#e9f3f0"
          strokeWidth="2"
          fill="none"
          opacity={0.25 + (w.y / 900) * 0.25}
          strokeLinecap="round"
        />
      ))}
      {sparkles.map((s, i) => (
        <path key={i} className={reduced ? "" : "is-twinkle"} style={{ animationDelay: `${-s.d}s` }} d={`M ${s.x} ${s.y - 4} L ${s.x + 1.2} ${s.y} L ${s.x} ${s.y + 4} L ${s.x - 1.2} ${s.y} Z`} fill="#fffaf0" opacity="0" />
      ))}
    </g>
  );
}
