"use client";
import { useState } from "react";
import { EXPIRY_PRESETS_HOURS } from "@/shared/contracts";
import type { ExpiryChoice } from "@/server/bottles/expiry";

/** Presets 1h/6h/24h (default)/48h plus custom. The countdown starts when Goose sets off. */
export function ExpiryPicker({ value, onChange }: { value: ExpiryChoice; onChange: (v: ExpiryChoice) => void }) {
  const [custom, setCustom] = useState("");
  return (
    <fieldset className="flex flex-wrap items-center gap-1.5">
      <legend className="sr-only">Expires after</legend>
      {EXPIRY_PRESETS_HOURS.map((h) => {
        const active = value.kind === "preset" && value.hours === h;
        return (
          <button
            key={h}
            type="button"
            aria-pressed={active}
            onClick={() => onChange({ kind: "preset", hours: h })}
            className={`rounded-full px-2.5 py-0.5 text-xs transition ${active ? "bg-deep-water text-goose-cream shadow-[0_2px_0_#3c6070]" : "paper-chip text-ui-ink"}`}
          >
            {h}h
          </button>
        );
      })}
      <label className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${value.kind === "custom" ? "bg-deep-water text-white" : "bg-ui-background text-ui-ink"}`}>
        <span>Custom</span>
        <input
          type="datetime-local"
          value={custom}
          onChange={(e) => {
            setCustom(e.target.value);
            const d = new Date(e.target.value); // local wall time → UTC
            if (!Number.isNaN(d.getTime())) onChange({ kind: "custom", at: d.toISOString() });
          }}
          className="w-[11.5rem] bg-transparent text-xs focus:outline-none"
          aria-label="Custom expiry time"
        />
      </label>
    </fieldset>
  );
}
