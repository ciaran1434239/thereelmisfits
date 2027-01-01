import { NextResponse } from "next/server";

// Audience voting is intentionally paused for the films-only beta.
// Preserve historical votes for a future provenance audit; do not aggregate
// or accept unauthenticated votes via this legacy endpoint.
function unavailable() {
  return NextResponse.json(
    { error: "Audience voting is not available during the beta." },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}
export const GET = unavailable;
export const POST = unavailable;
