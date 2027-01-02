import { PUBLIC_REVIEW_COLUMNS } from "@/lib/data/public-review-columns";
import { PUBLIC_QUALITY_STATUSES, displayMovieTitle, displayQuote } from "@/lib/data/review-integrity";
import { distinctScored, tally } from "@/lib/data/critic-score";
import { scopeKey, scopeLabel, verifiedNeutral } from "@/lib/reviews/scope";
import { videoId } from "@/lib/data/home-rules";
import { notFound } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { Avatar } from "@/components/home/avatar";
import { ReviewArtwork } from "@/components/home/review-artwork";
import "../../home.css";

export const dynamic = "force-dynamic";

export default async function ChannelPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  let creatorResult = await supabase.from("creators").select("id,name,handle,avatar_url,youtube_channel_id").eq("handle", handle).maybeSingle();
  if (creatorResult.error) throw creatorResult.error;
  // Directory links can fall back to an id when no channel handle is available.
  if (!creatorResult.data && (/^[0-9]+$/.test(handle) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(handle)))
    creatorResult = await supabase.from("creators").select("id,name,handle,avatar_url,youtube_channel_id").eq("id", handle).maybeSingle();
  if (creatorResult.error) throw creatorResult.error;
  const creator = creatorResult.data;
  if (!creator) notFound();

  const fetchPage = (offset: number) => supabase.from("reviews")
    .select(`${PUBLIC_REVIEW_COLUMNS},movies(id,title,backdrop_path),shows(id,title,backdrop_path)`, { count: "exact" })
    .in("quality_status", PUBLIC_QUALITY_STATUSES).eq("creator_id", creator.id)
    .order("posted_at", { ascending: false, nullsFirst: false }).order("id", { ascending: false }).range(offset, offset + 499);
  type Review = NonNullable<Awaited<ReturnType<typeof fetchPage>>["data"]>[number];
  const reviews: Review[] = [];
  for (let offset=0;;) {
    const { data, error, count } = await fetchPage(offset);
    if (error) throw error;
    if (!data?.length) break;
    reviews.push(...data);
    offset += data.length;
    if (count != null && offset >= count) break;
  }
  const eligible = reviews.filter(r => r.show_id != null
    ? r.movie_id == null && r.game_id == null && r.quality_status === "verified" && scopeKey(r.season_number, r.episode_number) !== null
    : r.movie_id != null && r.game_id == null);
  const films = tally(distinctScored(eligible.filter(r => r.movie_id != null), r => ({ creator: String(r.creator_id), target: String(r.movie_id) })));
  return (
    <div className="rm-home bg-[#F8F5EE] text-[#191919] min-h-[65vh]">
      <div className="wrap py-10 sm:py-14">
        <Link href="/channels" className="text-link">← All critics</Link>
        <div className="flex flex-wrap items-center gap-6 py-7 mb-6">
          <Avatar name={creator.name} src={creator.avatar_url} size={132}/>
          <div className="min-w-0 flex-1">
            <h1 className="font-[Barlow] text-5xl sm:text-6xl leading-none break-words">{creator.name}</h1>
            {creator.handle && <p className="mt-2 text-[#595959]">@{creator.handle.replace(/^@/, "")}</p>}
            <p className="mt-2 font-bold">{films.total} scored film reviews{films.pct !== null && ` · ${films.pct}% recommend rate`}</p>
          </div>
          {creator.youtube_channel_id && <a className="rounded-sm bg-[#c8201f] text-white px-5 py-3 font-bold" href={`https://www.youtube.com/channel/${encodeURIComponent(creator.youtube_channel_id)}`} target="_blank" rel="noopener noreferrer">YouTube channel ↗</a>}
        </div>
        <div className="section-heading"><h2>Latest <em>reviews</em></h2></div>
        {!eligible.length && <p>No eligible reviews available yet.</p>}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-5 gap-y-9">
          {eligible.map(r => {
            const movie = Array.isArray(r.movies) ? r.movies[0] : r.movies;
            const show = Array.isArray(r.shows) ? r.shows[0] : r.shows;
            const title = movie ?? show;
            if (!title) return null;
            const isTV = r.show_id != null;
            const href = isTV ? `/show/${title.id}${r.season_number ? "/season/"+r.season_number : ""}${r.episode_number ? "/episode/"+r.episode_number : ""}` : `/movie/${title.id}`;
            const video = videoId(r.youtube_video_id);
            const quote = typeof r.recommend === "boolean" ? displayQuote(r.snippet, r.recommend, 180) : null;
            return <article key={r.id} className="min-w-0">
              <Link href={href as any} className="block film-image">
                <ReviewArtwork src={title.backdrop_path ? "https://image.tmdb.org/t/p/w780"+title.backdrop_path : null} title={title.title} sizes="(max-width:640px) 45vw, (max-width:1024px) 30vw, 24vw"/>
              </Link>
              <Link href={href as any} className="film-name">{displayMovieTitle(title.title)}</Link>
              {isTV && <p className="text-sm text-[#595959]">{scopeLabel(r.season_number,r.episode_number)}</p>}
              <strong className={r.recommend === true ? "positive" : r.recommend === false ? "negative" : "muted"}>{r.recommend === true ? "Recommends" : r.recommend === false ? "Skips it" : verifiedNeutral(r) ? "Mixed" : "Unscored"}</strong>
              {quote && <blockquote className="text-sm mt-2 leading-relaxed">“{quote}”</blockquote>}
              {video && <a href={`https://www.youtube.com/watch?v=${video}`} className="text-link block mt-2" target="_blank" rel="noopener noreferrer">Watch review ↗</a>}
            </article>;
          })}
        </div>
      </div>
    </div>
  );
}
