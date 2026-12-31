"use client";
import { useState } from "react";

type Plan = {
  films: {
    id: number;
    title: string;
    legacyVotes: number;
    verifiedVotes: number;
  }[];
  selected: {
    id: string;
    movieId: number;
    critic: string;
    recommend: boolean | null;
  }[];
};
export function BetaAuditPlan({ onOpen }: { onOpen: (id: string) => void }) {
  const [plan, setPlan] = useState<Plan | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function load() {
    setBusy(true);
    setError("");
    setPlan(null);
    try {
      const response = await fetch("/api/admin/beta-audit-plan", {
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok || !result.success)
        throw Error(result.error ?? "Could not load plan.");
      setPlan(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load plan.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rd-outcome">
      <strong>Prioritise homepage films</strong>
      <p>
        Prepare a review-only launch audit, starting with the lead and charts.
        No AI calls or score changes.
      </p>
      <button className="rd-button quiet" disabled={busy} onClick={load}>
        {busy
          ? "Preparing…"
          : plan
            ? "Refresh priority list"
            : "Prepare priority list"}
      </button>
      {error && (
        <p role="alert" className="rd-error">
          {error}
        </p>
      )}
      {plan && (
        <div aria-live="polite">
          <p>
            {plan.films.length} promoted or chart films ·{" "}
            {plan.films.reduce((n, f) => n + f.legacyVotes, 0)} legacy votes ·{" "}
            {plan.films.reduce((n, f) => n + f.verifiedVotes, 0)} verified
            votes.
          </p>
          {plan.selected.length === 0 ? (
            <p>No eligible legacy sources in the current selection.</p>
          ) : (
            <details open>
              <summary>{plan.selected.length} priority review sources</summary>
              <ul className="rd-issues">
                {plan.selected.map((row) => (
                  <li key={row.id}>
                    <button className="rd-link" onClick={() => onOpen(row.id)}>
                      {plan.films.find((f) => f.id === row.movieId)?.title ??
                        "Film"}{" "}
                      · {row.critic}
                    </button>{" "}
                    —{" "}
                    {row.recommend === true
                      ? "Recommend"
                      : row.recommend === false
                        ? "Skip it"
                        : "Unscored"}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
