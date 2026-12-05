"use client";
/** Floating lab switcher: pick a version per audit finding. Lab branch only. */
import { useState } from "react";
import { EXPERIMENTS, setAllLab, setLab, useLabAll } from "./lab";

export function LabDropdown() {
  const [open, setOpen] = useState(false);
  const choice = useLabAll();
  const changed = EXPERIMENTS.filter((e) => (choice[e.id] ?? "v0") !== "v0").length;
  const [picks, setPicks] = useState<string | null>(null);
  const copyPicks = () => {
    const lines = EXPERIMENTS.map((e) => {
      const v = choice[e.id] ?? "v0";
      return `${e.title}: ${v} · ${e.versions.find((x) => x.id === v)?.label ?? ""}`;
    });
    const text = `${lines.join("\n")}\n?lab=${EXPERIMENTS.map((e) => `${e.id}:${choice[e.id] ?? "v0"}`).join(",")}`;
    setPicks(text);
    navigator.clipboard?.writeText(text).catch(() => {});
  };
  return (
    <div className="fixed left-1/2 top-2 z-[100] -translate-x-1/2 text-ui-ink max-md:top-[3.6rem]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="paper flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-deep-water"
      >
        <span aria-hidden className="size-2 rounded-full bg-goose-bill" />
        Design lab{changed ? ` · ${changed} changed` : ""}
        <span aria-hidden>{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="paper absolute left-1/2 mt-2 max-h-[min(36rem,calc(100dvh-6rem))] w-[min(24rem,calc(100vw-1.5rem))] -translate-x-1/2 overflow-y-auto rounded-2xl p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="font-display text-lg">Versions</p>
            <div className="flex gap-1.5 text-[11px]">
              <button type="button" className="paper-chip px-2 py-0.5" onClick={() => setAllLab(() => "v0")}>All current</button>
              <button type="button" className="paper-chip px-2 py-0.5" onClick={() => setAllLab((e) => e.versions.at(-1)!.id)}>All newest</button>
              <button type="button" className="paper-chip px-2 py-0.5" onClick={copyPicks}>Copy my picks</button>
            </div>
          </div>
          {picks && (
            <div className="mb-2.5">
              <p className="mb-1 text-[11px] text-ui-muted">Copied. If it didn&apos;t copy, select this text:</p>
              <textarea readOnly value={picks} rows={6} onFocus={(ev) => ev.currentTarget.select()} className="paper-field w-full rounded-lg px-2 py-1 font-mono text-[10px] leading-snug" />
            </div>
          )}
          <ul className="space-y-2.5">
            {EXPERIMENTS.map((e) => (
              <li key={e.id} className="paper-flat rounded-xl p-2.5">
                <label className="block">
                  <span className="block text-[13px] font-semibold">{e.title}</span>
                  <span className="mb-1.5 block text-[11px] leading-snug text-ui-muted">{e.issue}</span>
                  <select
                    value={choice[e.id] ?? "v0"}
                    onChange={(ev) => setLab(e.id, ev.target.value)}
                    className="paper-field w-full rounded-lg px-2 py-1 text-xs"
                  >
                    {e.versions.map((v) => (
                      <option key={v.id} value={v.id}>{v.id} · {v.label}</option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
