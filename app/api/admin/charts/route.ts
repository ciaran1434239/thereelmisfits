import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import { isEditorialListId } from "@/lib/data/editorial-list-id";
import { editorialSaveArgs } from "@/lib/data/editorial-save";

export const dynamic = "force-dynamic";
const failure = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });

export async function GET() {
  const { data, error } = await adminSupabase().from("charts")
    .select("*, chart_entries(*)").order("created_at", { ascending: false });
  if (error) return failure(error.message, 500);
  return NextResponse.json({ success: true, charts: data ?? [] });
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return failure("Invalid request");
  } catch { return failure("Invalid request"); }

  if (body.action === "save_chart") {
    let args;
    try { args = editorialSaveArgs(body); }
    catch (error) { return failure(error instanceof Error ? error.message : "Invalid list"); }
    const { data, error } = await adminSupabase().rpc("save_editorial_chart", args);
    if (error || data !== args.p_id) return failure(error?.message ?? "Save could not be confirmed", 500);
    return NextResponse.json({ success: true, id: data });
  }

  if (!isEditorialListId(body.id)) return failure("Invalid list ID");
  if (body.action === "unpublish_chart") {
    const { data, error } = await adminSupabase().from("charts")
      .update({status: "draft", updated_at: new Date().toISOString()})
      .eq("id", body.id).select("id").maybeSingle();
    if (error) return failure(error.message, 500);
    if (!data) return failure("List not found", 404);
    return NextResponse.json({ success: true });
  }
  if (body.action === "delete_chart") {
    // The existing FK cascades entries, so deletion is one atomic statement.
    const { data, error } = await adminSupabase().from("charts")
      .delete().eq("id", body.id).select("id").maybeSingle();
    if (error) return failure(error.message, 500);
    if (!data) return failure("List not found", 404);
    return NextResponse.json({ success: true });
  }
  // Old multi-request saves must not silently run alongside the atomic editor.
  return failure("Unsupported action. Refresh the list editor and try again.");
}
