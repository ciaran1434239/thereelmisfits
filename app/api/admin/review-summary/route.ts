import { NextResponse } from 'next/server';
import { adminSupabase } from "@/lib/supabase-admin";

export const dynamic = 'force-dynamic';

// Exact counts, not a row-limited client-side count.
export async function GET() {
  const count = () => adminSupabase().from('reviews').select('id', { count: 'exact', head: true });
  const results = await Promise.all([
    count().in('quality_status', ['pending', 'legacy']).is('recommend', null).eq('is_manual_override', false),
    count().eq('quality_status', 'needs_review'),
    count().eq('quality_status', 'legacy').not('recommend', 'is', null).eq('is_manual_override', false),
    count().eq('quality_status', 'verified'),
  ]);
  if (results.some(r => r.error)) return NextResponse.json({success:false,error:'Could not load review counts'}, {status:500});
  return NextResponse.json({
    success: true, pending: results[0].count ?? 0, withheld: results[1].count ?? 0,
    legacy: results[2].count ?? 0, verified: results[3].count ?? 0,
  });
}
