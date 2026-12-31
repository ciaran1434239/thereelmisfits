import { NextRequest, NextResponse } from "next/server";
import { searchCatalogue } from "@/lib/search/catalogue";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  return NextResponse.json(
    await searchCatalogue(req.nextUrl.searchParams.get("q") ?? "", 8),
  );
}
