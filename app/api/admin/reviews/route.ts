import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase } from "@/lib/supabase-admin";

export const dynamic = 'force-dynamic';

// GET /api/admin/reviews?search=term&limit=100&offset=0
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const search = url.searchParams.get('search')?.trim() ?? '';
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit')) || 25));
  const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
  const creator = url.searchParams.get('creator_id');
  const id = url.searchParams.get('id');

  let query = adminSupabase().from('reviews')
    .select(`
      id,
      title,
      snippet,
      score,
      recommend,
      is_manual_override,
      quality_status,
      quality_audit,
      posted_at,
      youtube_video_id,
      season_number,
      episode_number,
      is_neutral,
      movies(id, title, release_date),
      shows(id, title, first_air_date),
      games(id, title),
      creators(id, name, avatar_url)
    `, { count: 'exact' })
    .order('posted_at', { ascending: false })
    .order('id', { ascending: true })
    .range(offset, offset + limit - 1);

  const medium = url.searchParams.get('medium');
  if (medium === 'tv') query = query.not('show_id', 'is', null);
  else if (medium === 'movie') query = query.not('movie_id', 'is', null);
  const quality = url.searchParams.get('quality');
  if (quality === 'pending') query = query.in('quality_status', ['legacy','pending']).is('recommend', null).eq('is_manual_override', false);
  else if (quality === 'legacy') query = query.eq('quality_status', 'legacy').not('recommend', 'is', null).eq('is_manual_override', false);
  else if (quality === 'needs_review' || quality === 'verified') query = query.eq('quality_status', quality);
  if (creator) query = query.eq('creator_id', creator);
  if (id) query = query.eq('id', id);
  if (search) query = query.ilike('title', `%${search}%`);

  const { data, error, count } = await query;

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, reviews: data ?? [], total: count ?? 0 });
}

// PATCH /api/admin/reviews
// Body: { id: string, action: 'clear_snippet' }  — clears the snippet field
// Body: { id: string, movie_id?: number, show_id?: number } — reclassify
export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const { id, action, movie_id, show_id } = body;

  if (!id) {
    return NextResponse.json({ success: false, error: 'Missing id' }, { status: 400 });
  }

  // Clear snippet action
  if (action === 'clear_snippet') {
    const { error } = await adminSupabase().from('reviews').update({ snippet: null }).eq('id', id);
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  }

  // Reclassify action
  if (!movie_id && !show_id) {
    return NextResponse.json({ success: false, error: 'Missing id or target' }, { status: 400 });
  }

  if (body.confirmIdentity !== true || (!!movie_id === !!show_id)) return NextResponse.json({success:false,error:'Confirm one correct target first'},{status:400});
  // Reassignment is not evidence that the old verdict belongs to this target.
  // Keep old score/quote for human review but withhold the record.
  const season = body.season_number ?? null;
  if (show_id && (body.season_number === undefined || (season !== null && (!Number.isInteger(season) || season < 1)))) return NextResponse.json({success:false,error:'Choose a verified TV season or explicitly confirm the whole series'}, {status:400});
  const update = { ...(movie_id ? {movie_id,show_id:null} : {show_id,movie_id:null}), game_id:null, season_number:show_id ? season : null, episode_number:null, is_neutral:false, quality_status:'needs_review', quality_audit:{engine:'manual',checkedAt:new Date().toISOString(),reason:'reassigned_verify_verdict_before_publishing'} };

  const { error } = await adminSupabase().from('reviews').update(update).eq('id', id);

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}

// DELETE /api/admin/reviews
// Body: { id: string } — single delete
// Body: { ids: string[] } — bulk delete
export async function DELETE(req: NextRequest) {
  const body = await req.json();

  // Bulk delete
  if (Array.isArray(body.ids)) {
    if (!body.ids.length) {
      return NextResponse.json({ success: false, error: 'No ids provided' }, { status: 400 });
    }
    const { error } = await adminSupabase().from('reviews').delete().in('id', body.ids);
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true, deleted: body.ids.length });
  }

  // Single delete
  const { id } = body;
  if (!id) {
    return NextResponse.json({ success: false, error: 'Missing id' }, { status: 400 });
  }

  const { error } = await adminSupabase().from('reviews').delete().eq('id', id);

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}