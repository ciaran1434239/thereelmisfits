import { NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
    return NextResponse.json({
      success: true,
      ready: false,
      message:
        "No server-only key configured. Existing local access is still in transition.",
    });
  try {
    // Admin-only, read-only request; discard all returned user data and do not log it.
    const { error } = await adminSupabase().auth.admin.listUsers({
      page: 1,
      perPage: 1,
    });
    if (error)
      return NextResponse.json({
        success: true,
        ready: false,
        message:
          "The configured key could not perform an administrator-only check. Check the key and project.",
      });
    return NextResponse.json({
      success: true,
      ready: true,
      message:
        "Server-only administrator access verified. This verifies credentials only; database permissions are checked separately.",
    });
  } catch {
    return NextResponse.json({
      success: true,
      ready: false,
      message: "Could not verify the server-only key.",
    });
  }
}
