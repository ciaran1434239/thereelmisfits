import { NextRequest, NextResponse } from "next/server";
import { visitorRegion } from "@/lib/data/home-discovery";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const region = await visitorRegion(
    req.nextUrl.searchParams.get("region") ?? undefined,
  );
  return NextResponse.json(
    { region },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
