import { NextResponse } from 'next/server';
import { adminSupabase } from "@/lib/supabase-admin";

export async function GET() {
  const [{ data: reviewsWithShow }, { data: showsCount }, { data: sampleShows }] = await Promise.all([
    adminSupabase().from('reviews').select('show_id').not('show_id', 'is', null).limit(5),
    adminSupabase().from('shows').select('id', { count: 'exact', head: true }),
    adminSupabase().from('shows').select('id, title, first_air_date').limit(5),
  ]);

  const showIds = (reviewsWithShow ?? []).map((r: any) => r.show_id);
  const { data: matchingShows } = showIds.length
    ? await adminSupabase().from('shows').select('id, title').in('id', showIds)
    : { data: [] };

  return NextResponse.json({
    reviewsWithShowId: reviewsWithShow?.length ?? 0,
    sampleShowIds: showIds,
    showsInDb: sampleShows?.length ?? 0,
    sampleShows,
    matchingShowsFound: matchingShows?.length ?? 0,
    matchingShows,
  });
}
