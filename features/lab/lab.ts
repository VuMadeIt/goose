"use client";
/**
 * Design lab (lab branch only, never shipped): each experiment is one thing the audit found odd,
 * with the current design as v0 and redesigns after it. The chosen version per experiment lives in
 * localStorage (and `?lab=id:v,id:v` in the URL, for sharing a combination).
 */
import { useSyncExternalStore } from "react";

export type Experiment = { id: string; title: string; issue: string; versions: { id: string; label: string }[] };

export const EXPERIMENTS: Experiment[] = [
  {
    id: "signs",
    title: "Interest signs",
    issue: "Dark wood under dark ink: the darkest 10% of the board is below AA contrast; no icon per interest.",
    versions: [
      { id: "v0", label: "Current: dark wood, text only" },
      { id: "v1", label: "Lighter wood (AA) + engraved icon" },
    ],
  },
  {
    id: "reeds",
    title: "Lake reeds",
    issue: "The shore reeds are flat vector sticks next to the painted lake.",
    versions: [
      { id: "v0", label: "Current: vector reeds" },
      { id: "v1", label: "Painted watercolor reeds and cattails" },
      { id: "v2", label: "Painted irises and rushes" },
      { id: "v3", label: "Painted wildflower meadow and loosestrife" },
      { id: "v4", label: "Painted ferns and golden plumes" },
      { id: "v5", label: "Painted mixed marsh (all of the above)" },
      { id: "v6", label: "Vector: watercolor leaf blades and cattails" },
    ],
  },
  {
    id: "goose-look",
    title: "The goose",
    issue: "The vector goose doesn't match the new painted goose character.",
    versions: [
      { id: "v0", label: "Current: vector goose" },
      { id: "v1", label: "Painted goose (long neck, tuft, brown outline)" },
      { id: "v2", label: "Vector: gouache (soft shading, feather rows)" },
      { id: "v3", label: "Vector: watercolor wash (bleed, blooms, pooled edge)" },
      { id: "v4", label: "Vector: ink outline + wash (brown line, hatched belly)" },
      { id: "v5", label: "Vector: risograph (peach offset, grain speckle)" },
      { id: "v6", label: "Vector: cut paper (fibres, lifted shadow)" },
    ],
  },
  {
    id: "many-friends",
    title: "Islands: more than 6 friends",
    issue: "Long thin bridges radiate like a sun; islands shrink and labels get unreadable.",
    versions: [
      { id: "v0", label: "Current: one flat ring" },
      { id: "v1", label: "Two staggered rings" },
      { id: "v2", label: "6 closest + '+N more' harbour" },
      { id: "v3", label: "Page through 6 at a time" },
    ],
  },
  {
    id: "portrait-islands",
    title: "Islands on a phone",
    issue: "On a tall screen the arc is wider than the view: outer friends are cut off at the edges.",
    versions: [
      { id: "v0", label: "Current: wide arc, cropped" },
      { id: "v1", label: "Zoom out to fit the width" },
      { id: "v2", label: "Tall zig-zag layout for phones" },
    ],
  },
  {
    id: "topbar",
    title: "Phone top bar",
    issue: "'Your islands' wraps onto 2 lines and 'Back to the lake' onto 3.",
    versions: [
      { id: "v0", label: "Current" },
      { id: "v1", label: "Short labels: Islands / Lake" },
      { id: "v2", label: "Icon-only round buttons" },
    ],
  },
  {
    id: "headline",
    title: "Lake headline on a phone",
    issue: "The forced line break leaves 'closer' alone on its own line.",
    versions: [
      { id: "v0", label: "Current" },
      { id: "v1", label: "Balanced wrap" },
      { id: "v2", label: "Smaller, two even lines" },
    ],
  },
  {
    id: "release-sheet",
    title: "Message card on a phone",
    issue: "The card covers most of the screen, so you can't see the islands your message goes to.",
    versions: [
      { id: "v0", label: "Current: full card" },
      { id: "v1", label: "Compact: message + names, details on tap" },
      { id: "v2", label: "Peek sheet: pull up to review" },
    ],
  },
  {
    id: "meta-icons",
    title: "Card icons",
    issue: "👥 and ⏱ are system emoji: off-style, and blank boxes where the emoji font is missing.",
    versions: [
      { id: "v0", label: "Current: emoji" },
      { id: "v1", label: "Inked line icons" },
    ],
  },
  {
    id: "empty-states",
    title: "Empty Inbox and Sent",
    issue: "One grey sentence in a big empty panel; no next step.",
    versions: [
      { id: "v0", label: "Current" },
      { id: "v1", label: "Painted goose + one action" },
    ],
  },
  {
    id: "flock-list",
    title: "Flock list",
    issue: "Friends are a bare list of names.",
    versions: [
      { id: "v0", label: "Current" },
      { id: "v1", label: "Goose avatars on paper rows" },
    ],
  },
  {
    id: "surf",
    title: "Surf at the cliffs",
    issue: "The foam sits a band of water away from the rock instead of breaking against it.",
    versions: [
      { id: "v0", label: "Current: foam collar below the cliff" },
      { id: "v1", label: "Flush: surf hugs and splashes the rock" },
      { id: "v2", label: "Current foam, moved in so it hits the rock" },
    ],
  },
  {
    id: "zoom-ctl",
    title: "Zoom buttons on a phone",
    issue: "The +/− stack sits on top of the islands right above the composer.",
    versions: [
      { id: "v0", label: "Current" },
      { id: "v1", label: "Small pill under the top bar" },
    ],
  },
];

const KEY = "goose-lab";
const EVT = "goose-lab-change";
type Choice = Record<string, string>;

function read(): Choice {
  if (typeof window === "undefined") return {};
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Choice;
    const q = new URLSearchParams(location.search).get("lab");
    if (q) for (const pair of q.split(",")) { const [id, v] = pair.split(":"); if (id && v) saved[id] = v; }
    return saved;
  } catch {
    return {};
  }
}

let cache: Choice | null = null;
let cacheStr = "";
function snapshot(): string {
  const c = read();
  const s = JSON.stringify(c);
  if (s !== cacheStr) { cache = c; cacheStr = s; }
  return cacheStr;
}

export function setLab(id: string, v: string) {
  const c = read();
  c[id] = v;
  localStorage.setItem(KEY, JSON.stringify(c));
  const u = new URL(location.href);
  if (u.searchParams.has("lab")) { u.searchParams.delete("lab"); history.replaceState(null, "", u); }
  window.dispatchEvent(new Event(EVT));
}

export function setAllLab(pick: (e: Experiment) => string) {
  const c: Choice = {};
  for (const e of EXPERIMENTS) c[e.id] = pick(e);
  localStorage.setItem(KEY, JSON.stringify(c));
  window.dispatchEvent(new Event(EVT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVT, cb); window.removeEventListener("storage", cb); };
}

export function useLabAll(): Choice {
  const s = useSyncExternalStore(subscribe, snapshot, () => "{}");
  void s;
  return cache ?? {};
}

/** The version picked for an experiment ("v0" = the current design). */
export function useLab(id: string): string {
  return useLabAll()[id] ?? "v0";
}
