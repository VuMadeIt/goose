import { routeLabel, type DiscoveryView } from "./state";

/** Accessible textual results: routes, evidence and honest limitations. */
export function Results({ result }: { result: DiscoveryView }) {
  return (
    <section aria-label="Suggestions" className="space-y-3">
      {result.candidates.length === 0 && <p className="text-ui-muted">Nobody clear yet. A friend could forward your message by hand.</p>}
      <ol className="space-y-2">
        {result.candidates.map((c) => (
          <li key={c.candidateRowId} className="rounded-lg bg-ui-background/80 px-3 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium text-ui-ink">{c.displayLabel}</span>
              <span className="text-xs text-ui-muted">{c.isStrong ? "strong match" : "possible match"}</span>
            </div>
            <p className="text-sm text-ui-ink/80">{c.explanation}</p>
            {c.evidence.length > 0 && <p className="mt-1 text-xs text-ui-muted">“{c.evidence[0]!.excerptOrSummary}”</p>}
            <p className="mt-1 text-xs text-ui-muted">
              {c.deliveryChannel === "in_app" ? "Can receive it in Goose" : `Only ${routeLabel(result.routeLabels, c.paths[0]!)} can pass it on`}
            </p>
          </li>
        ))}
      </ol>
      {result.limitations.length > 0 && (
        <ul className="space-y-1 text-xs text-ui-muted">
          {result.limitations.map((l) => (
            <li key={l}>· {l}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
