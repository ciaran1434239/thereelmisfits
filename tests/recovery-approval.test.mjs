import test from "node:test";
import assert from "node:assert/strict";
import {
  approvalCandidate,
  approvalSignature,
  validCandidate,
  validDraft,
  sourceBlockers,
} from "../lib/reviews/recovery-approval.ts";
import { REMATCH_ENGINE } from "../lib/reviews/recovery-queue.ts";
const row = {
  id: "00000000-0000-4000-8000-000000000001",
  videoId: "abcdefghijk",
  creatorId: "creator",
  medium: "movie",
  targetId: 1,
  season: null,
  episode: null,
  storedVerdict: "skip",
  reason: "mismatch",
};
const report = {
  id: row.id,
  videoId: row.videoId,
  engine: REMATCH_ENGINE,
  kind: "verified",
  target: {
    id: 2,
    title: "Example Gate",
    medium: "movie",
    releaseDate: "1987-04-21",
    season: null,
  },
  inspection: {
    scopeChanged: false,
    targetChanged: true,
    verification: {
      identity: "confirmed",
      verdict: "skip",
      medium: "movie",
      scope: "whole",
      season: null,
      episode: null,
      scopeEvidenceSupported: true,
      verdictSupported: true,
      quoteSupported: true,
      firsthandVerdictSupported: true,
      channelVerdictSupported: true,
    },
  },
  result: {
    recommend: false,
    isNeutral: false,
    snippet: "I would skip this movie.",
    verdictEvidence: "I would skip this movie.",
  },
};
const c = approvalCandidate(row, report);
test("eligible correction requires matching source, explicit movie scope, a binary verified verdict and same row", () => {
  assert.ok(c);
  assert.equal(c.recommend, false);
  assert.equal(
    approvalCandidate(row, { ...report, videoId: "zzzzzzzzzzz" }),
    null,
  );
  assert.equal(approvalCandidate(row, { ...report, kind: "held" }), null);
  assert.equal(
    approvalCandidate(row, {
      ...report,
      inspection: { ...report.inspection, scopeChanged: true },
    }),
    null,
  );
  assert.equal(
    approvalCandidate(row, {
      ...report,
      inspection: {
        ...report.inspection,
        verification: {
          ...report.inspection.verification,
          channelVerdictSupported: false,
        },
      },
    }),
    null,
  );
  assert.equal(
    approvalCandidate(row, {
      ...report,
      result: { ...report.result, recommend: true },
    }),
    null,
  );
  assert.equal(
    approvalCandidate(row, { ...report, target: { ...report.target, id: 1 } }),
    null,
  );
  assert.equal(validCandidate({ ...c, releaseDate: "2026-02-31" }), false);
});
test("source approval requires explicit confirmation, note, and same immutable proposal, but quote may be omitted", () => {
  const d = {
    signature: approvalSignature(c),
    decision: "approve",
    titleConfirmed: true,
    verdictConfirmed: true,
    includeQuote: false,
    note: "At 8:22 critic confirms negative verdict.",
    checkedAt: "2026-12-31T12:00:00Z",
  };
  assert.ok(validDraft(c, d));
  assert.equal(validDraft(c, { ...d, titleConfirmed: false }), false);
  assert.equal(validDraft({ ...c, recommend: true }, d), false);
  assert.equal(validDraft(c, { ...d, note: "short" }), false);
  assert.ok(
    validDraft(c, {
      ...d,
      decision: "withhold",
      titleConfirmed: false,
      verdictConfirmed: false,
    }),
  );
  assert.equal(
    validDraft(
      { ...c, snippet: null },
      {
        ...d,
        signature: approvalSignature({ ...c, snippet: null }),
        includeQuote: true,
      },
    ),
    false,
  );
});
test("preflight checks original title, explicit older year, captions, and optional quote", () => {
  const source = {
    videoId: row.videoId,
    title: "Example Gate (1987) Movie Review",
    publishedAt: "2026-12-01",
    description: "",
    channelId: "creator",
  };
  assert.deepEqual(
    sourceBlockers(c, source, "I would skip this movie.", true),
    [],
  );
  assert.ok(
    sourceBlockers(
      c,
      source,
      "I have not yet watched this film. I would skip this movie.",
      true,
    ).some((reason) => reason.includes("film was not watched")),
  );
  assert.deepEqual(
    sourceBlockers(
      c,
      source,
      "I saw the film at an early screening. I would skip this movie.",
      true,
    ),
    [],
  );
  assert.ok(
    sourceBlockers(
      c,
      { ...source, title: "Example Gate (1999) Movie Review" },
      "I would skip this movie.",
      true,
    ).length,
  );
  assert.ok(
    sourceBlockers(
      c,
      { ...source, title: "Example Gate (1987) Episode 1" },
      "I would skip this movie.",
      true,
    ).length,
  );
  assert.ok(sourceBlockers(c, source, null, false).length);
  assert.ok(
    sourceBlockers(c, source, "I would recommend this movie.", false).length,
  );
  assert.deepEqual(
    sourceBlockers(
      { ...c, snippet: "I adored the film." },
      source,
      "I would skip this movie.",
      false,
    ),
    [],
  );
  assert.ok(
    sourceBlockers(
      { ...c, snippet: "I adored the film." },
      source,
      "I would skip this movie.",
      true,
    ).length,
  );
});

test("missing catalogue entry uses only exact verified TMDB ID/title/year and sanitizes image paths", async () => {
  const { existingRecoveryTarget, missingRecoveryTarget } =
    await import("../lib/reviews/recovery-target.ts");
  const film = {
    id: c.targetId,
    title: c.targetTitle,
    release_date: c.releaseDate,
    poster_path: "/valid.jpg",
    backdrop_path: "https://bad.example/x",
    overview: "Example film",
  };
  assert.deepEqual(existingRecoveryTarget(c, film), {
    id: c.targetId,
    title: c.targetTitle,
    release_date: c.releaseDate,
    createMissing: false,
  });
  assert.equal(existingRecoveryTarget(c, { ...film, id: c.oldId }), null);
  assert.equal(
    missingRecoveryTarget(c, { ...film, title: "Example Gate II" }),
    null,
  );
  assert.equal(
    missingRecoveryTarget(c, { ...film, release_date: "1999-01-01" }),
    null,
  );
  assert.equal(
    missingRecoveryTarget(c, { ...film, release_date: "1987-99-99" }),
    null,
  );
  const target = missingRecoveryTarget(c, film);
  assert.equal(target.createMissing, true);
  assert.equal(target.slug, "example-gate-2");
  assert.equal(target.poster_path, "/valid.jpg");
  assert.equal(target.backdrop_path, null);
});

test("same-film binary recovery uses the same strict independent verifier and human approval gate", async () => {
  const { CURRENT_RECOVERY_ENGINE, REFINEMENT_ENGINE } =
    await import("../lib/reviews/recovery-queue.ts");
  const same = {
    ...report,
    engine: CURRENT_RECOVERY_ENGINE,
    target: { ...report.target, id: row.targetId },
    inspection: { ...report.inspection, targetChanged: undefined },
  };
  const proposal = approvalCandidate(row, same);
  assert.ok(proposal);
  assert.equal(proposal.oldId, proposal.targetId);
  assert.equal(proposal.recommend, false);
  assert.equal(
    approvalCandidate(row, {
      ...same,
      result: { ...same.result, isNeutral: true, recommend: null },
    }),
    null,
  );
  assert.equal(
    approvalCandidate(row, {
      ...same,
      inspection: { ...same.inspection, targetChanged: true },
    }),
    null,
  );
  assert.equal(
    approvalCandidate(row, {
      ...same,
      inspection: {
        ...same.inspection,
        verification: {
          ...same.inspection.verification,
          firsthandVerdictSupported: false,
        },
      },
    }),
    null,
  );
  assert.equal(
    approvalCandidate(row, { ...same, engine: REFINEMENT_ENGINE }),
    null,
  );
  assert.ok(
    approvalCandidate(row, {
      ...same,
      engine: REFINEMENT_ENGINE,
      inspection: { ...same.inspection, targetChanged: false },
    }),
  );
  assert.equal(validCandidate({ ...proposal, targetId: 999 }), false);
  assert.equal(validDraft(proposal, undefined), false);
  const draft = {
    signature: approvalSignature(proposal),
    decision: "approve",
    titleConfirmed: true,
    verdictConfirmed: true,
    includeQuote: false,
    note: "Synthetic source-confirmation test fixture.",
    checkedAt: "2026-12-31T12:00:00Z",
  };
  assert.equal(validDraft(proposal, draft), true);
  assert.equal(
    validDraft(proposal, { ...draft, verdictConfirmed: false }),
    false,
  );
  assert.equal(validDraft({ ...proposal, recommend: true }, draft), false);
});

test("same-film restores cannot mistake a sequel containing the base title for the original", () => {
  const candidate = { ...c, oldId: c.targetId };
  const source = {
    videoId: row.videoId,
    title: "Example Gate II (1987) Movie Review",
    publishedAt: "2026-12-01",
    description: "",
    channelId: "creator",
  };
  assert.ok(
    sourceBlockers(candidate, source, "I would skip this movie.", true).some(
      (x) => x.includes("sequel"),
    ),
  );
});
