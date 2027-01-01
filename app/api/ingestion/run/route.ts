import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { adminSupabase } from "@/lib/supabase-admin";
import {
  authorizedAutomation,
  automationParams,
  automationStage,
  automationSummary,
} from "@/lib/reviews/automation";
import { GET as intake } from "../../deep-sync/route";
import { GET as verify } from "../../backfill/route";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";
const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(req: NextRequest) {
  // A separate machine credential, not an admin session or a service-role key.
  // Never authorize via query params or allow this token on other admin routes.
  if (
    !authorizedAutomation(
      process.env.REEL_INGESTION_ENABLED,
      process.env.REEL_INGESTION_TOKEN,
      req.headers.get("authorization"),
    )
  )
    return reply({ success: false, error: "Automation unavailable." }, 403);
  if (
    req.nextUrl.search ||
    req.headers.get("origin") ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({ success: false, error: "Invalid automation request." }, 400);
  const raw = await req.text().catch(() => "");
  let stage;
  try {
    stage = raw.length <= 128 ? automationStage(JSON.parse(raw)) : null;
  } catch {
    stage = null;
  }
  if (!stage)
    return reply({ success: false, error: "Invalid automation stage." }, 400);

  if (
    !process.env.SUPABASE_SERVICE_ROLE_KEY ||
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.OPENAI_API_KEY ||
    !process.env.TMDB_API_KEY ||
    !process.env.YOUTUBE_API_KEY ||
    (stage === "verify" && !process.env.RAPIDAPI_KEY)
  )
    return reply(
      { success: false, error: "Automation configuration incomplete." },
      503,
    );
  const db = adminSupabase();
  const id = randomUUID();
  const claim = await Promise.resolve(
    db.rpc("reel_claim_automation_run_v1", { p_stage: stage, p_id: id }),
  ).catch(() => null);
  if (!claim || claim.error || !claim.data)
    return reply(
      {
        success: false,
        error: "Run ledger unavailable. No provider calls made.",
      },
      503,
    );
  if (claim.data.claimed !== true) {
    const reason = claim.data.reason;
    if (reason === "window_already_used") {
      const previousStatus = claim.data.previousStatus;
      // A replay of a failed or unknown slot must not be interpreted as success.
      const completed = previousStatus === "completed";
      return reply({
        success: completed, stage, status: "skipped", reason,
        previousStatus: ["completed", "stopped", "failed", "running"].includes(previousStatus)
          ? previousStatus : "unknown",
      }, completed ? 200 : 409);
    }
    if (reason === "run_in_progress" || reason === "intake_not_completed")
      return reply({ success: false, stage, status: "skipped", reason }, 409);
    return reply({ success: false, error: "Run claim declined." }, 503);
  }
  let outcome: ReturnType<typeof automationSummary>;
  try {
    // No HTTP self-request, caller-controlled query, or auth bypass on legacy endpoints.
    const url = new URL(
      stage === "intake" ? "/api/deep-sync" : "/api/backfill",
      req.url,
    );
    url.search = automationParams(stage).toString();
    const response = await (stage === "intake" ? intake : verify)(
      new NextRequest(url),
    );
    outcome = automationSummary(stage, await response.json(), response.ok);
  } catch {
    outcome = automationSummary(stage, null, false);
  }
  const saved = await Promise.resolve(
    db
      .from("review_automation_runs")
      .update({
        status: outcome.status,
        summary: outcome.summary,
        finished_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("stage", stage)
      .eq("status", "running")
      .select("id"),
  ).catch(() => null);
  if (!saved || saved.error || !saved.data?.length)
    return reply(
      {
        success: false,
        stage,
        status: "unknown",
        error: "Run outcome not recorded. Do not retry this window.",
      },
      503,
    );
  return reply(
    { success: outcome.status === "completed", stage, ...outcome },
    outcome.status === "failed" ? 503 : 200,
  );
}
