"use client";
/**
 * Dev only: compare the hand-drawn nature art with free asset packs before choosing.
 * Pack images are their public preview images, shown from the publishers' sites (nothing downloaded).
 */
/* eslint-disable @next/next/no-img-element */
import { Tree as OldTree, IslandDefs, ISLAND_CSS } from "@/features/world/islands/art";
import { Cloud, NATURE_CSS, NatureDefs, Sun, Tree } from "@/features/world/art/nature";

const SKY = (
  <linearGradient id="cmp-sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stopColor="#a9a3c9" />
    <stop offset="0.5" stopColor="#e7b7b8" />
    <stop offset="1" stopColor="#f6c9a0" />
  </linearGradient>
);

function OldPanel() {
  return (
    <svg viewBox="0 0 600 340" className="w-full rounded-xl">
      <defs>{SKY}</defs>
      <IslandDefs />
      <style>{ISLAND_CSS}</style>
      <rect width="600" height="340" fill="url(#cmp-sky)" />
      <circle cx="430" cy="200" r="120" fill="#ffd9b8" opacity="0.5" />
      <circle cx="430" cy="205" r="46" fill="#fff4e4" opacity="0.95" />
      <g transform="translate(170 110)">
        <ellipse cx="0" cy="0" rx="120" ry="24" fill="#f6e2dc" opacity="0.75" />
        <circle cx="-40" cy="-14" r="30" fill="#f8e7e1" opacity="0.8" />
        <circle cx="10" cy="-24" r="38" fill="#fbeee8" opacity="0.85" />
        <circle cx="55" cy="-10" r="26" fill="#f6e0da" opacity="0.8" />
      </g>
      <rect y="250" width="600" height="90" fill="#8fb39a" />
      <OldTree x={120} y={300} s={1.6} fruit reduced={false} delay={0} />
      <OldTree x={220} y={305} s={1.2} fruit={false} reduced={false} delay={1} />
    </svg>
  );
}

function NewPanel() {
  return (
    <svg viewBox="0 0 600 340" className="w-full rounded-xl">
      <defs>{SKY}</defs>
      <NatureDefs />
      <style>{NATURE_CSS}</style>
      <rect width="600" height="340" fill="url(#cmp-sky)" />
      <g transform="translate(430 205)">
        <Sun r={46} />
      </g>
      <g transform="translate(170 130)">
        <Cloud w={250} seed={0.31} />
      </g>
      <g transform="translate(470 80)">
        <Cloud w={150} seed={0.72} />
      </g>
      <rect y="250" width="600" height="90" fill="#8fb39a" />
      <g transform="translate(120 300)">
        <Tree s={1.25} seed={0.2} fruit />
      </g>
      <g transform="translate(220 305)">
        <Tree s={0.95} seed={0.6} kind="sage" delay={1} />
      </g>
      <g transform="translate(300 302)">
        <Tree s={0.8} seed={0.9} kind="blossom" delay={2} />
      </g>
    </svg>
  );
}

const PACKS = [
  {
    name: "Kenney: Background Elements Redux",
    license: "CC0 (no credit needed)",
    url: "https://kenney.nl/assets/background-elements-redux",
    images: ["https://www.svgrepo.com/editorial/illustrations/kenney-background-elements-redux-1000x500.webp"],
  },
  {
    name: "SunGraphica: Nature pack with all elements",
    license: "CC-BY 4.0 (must credit SunGraphica)",
    url: "https://sungraphica.itch.io/nature-pack-with-all-elements",
    images: [
      "https://img.itch.zone/aW1hZ2UvMTI4OTU2MC83OTc5NjI0LnBuZw==/original/PmkdSF.png",
      "https://img.itch.zone/aW1hZ2UvMTI4OTU2MC83NTAzMDM4LmpwZw==/original/EiA8xF.jpg",
      "https://img.itch.zone/aW1hZ2UvMTI4OTU2MC83NTAzMDUxLnBuZw==/original/KQ8bgJ.png",
      "https://img.itch.zone/aW1hZ2UvMTI4OTU2MC83OTc5NjIyLnBuZw==/original/bAXFUx.png",
    ],
  },
];

export default function ArtCompare() {
  return (
    <main className="mx-auto max-w-5xl space-y-8 p-6 text-ui-ink">
      <h1 className="text-xl font-semibold">Nature art: hand-drawn vs asset packs</h1>
      <section className="grid gap-6 md:grid-cols-2">
        <figure>
          <figcaption className="mb-2 text-sm font-medium">Current (in the app today)</figcaption>
          <OldPanel />
        </figure>
        <figure>
          <figcaption className="mb-2 text-sm font-medium">New hand-drawn (ours, no license strings)</figcaption>
          <NewPanel />
        </figure>
      </section>
      {PACKS.map((p) => (
        <section key={p.name}>
          <h2 className="text-sm font-medium">
            <a href={p.url} className="underline" target="_blank" rel="noreferrer">
              {p.name}
            </a>{" "}
            <span className="text-ui-muted">· {p.license}</span>
          </h2>
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            {p.images.map((src) => (
              <img key={src} src={src} alt={`${p.name} preview`} className="w-full rounded-xl border border-ui-muted/20 bg-white" />
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
