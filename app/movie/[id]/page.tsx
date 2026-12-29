import { Art, details, Posters } from "@/components/movie/explore";
import { visitorRegion } from "@/lib/data/home-discovery";
import { REGIONS } from "@/lib/data/availability-rules";
import {
  displayMovieTitle,
  displayQuote,
  PUBLIC_QUALITY_STATUSES,
} from "@/lib/data/review-integrity";
import { videoId } from "@/lib/data/home-rules";
import { getScoreTier } from "@/lib/utils/score-tier";
import { MIN_REVIEWS_FOR_VERDICT as minimum } from "@/lib/utils/consensus-config";
import { supabase } from "@/lib/supabase";
import { AvatarPlain } from "@/components/ui/avatar-plain";
import { CommunityVote } from "@/components/movie/community-vote";
import { Play } from "lucide-react";

type Person = {
  id: number;
  name: string;
  character?: string;
  profile_path?: string;
  job?: string;
  department?: string;
};
const money = (n: number) =>
  n > 0 ? "$" + n.toLocaleString("en-US") : "Unavailable";
export default async function Movie({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ region?: string; filter?: string }>;
}) {
  const { id } = await params,
    q = await searchParams,
    region = await visitorRegion(q.region);
  const [m, reviews, votes] = await Promise.all([
    details("movie", id),
    supabase
      .from("reviews")
      .select(
        "id,recommend,snippet,posted_at,youtube_video_id,quality_status,creators(name,handle,avatar_url)",
      )
      .in("quality_status", PUBLIC_QUALITY_STATUSES)
      .eq("movie_id", Number(id))
      .order("posted_at", { ascending: false }),
    supabase.from("user_votes").select("recommend").eq("movie_id", Number(id)),
  ]);
  const rows = (reviews.data ?? []).map((r) => ({
    ...r,
    critic: Array.isArray(r.creators) ? r.creators[0] : r.creators,
    quote: displayQuote(r.snippet, r.recommend, 180),
  }));
  type Review = (typeof rows)[number];
  const yes = rows.filter((r) => r.recommend === true),
    no = rows.filter((r) => r.recommend === false),
    count = yes.length + no.length;
  const pct = count >= minimum ? Math.round((100 * yes.length) / count) : null;
  const choices: Record<string, Review[]> = {
    All: rows,
    Recommends: yes,
    "Skip it": no,
  };
  const filter =
    q.filter && Object.hasOwn(choices, q.filter) ? q.filter : "All";
  const crew: Person[] = m.credits?.crew ?? [],
    cast: Person[] = m.credits?.cast ?? [];
  const link = (p: Person, role: string) =>
    "/person/" + p.id + "?region=" + region + "&role=" + role;
  const names = (people: Person[], role: string) =>
    [...new Map(people.map((p) => [p.id, p])).values()].map((p, i) => (
      <span key={p.id}>
        {i ? ", " : ""}
        <a href={link(p, role)}>{p.name}</a>
      </span>
    ));
  const director = names(
      crew.filter((p) => p.job === "Director"),
      "Directing",
    ),
    writers = names(
      crew.filter((p) => p.department === "Writing"),
      "Writing",
    );
  const providers = m["watch/providers"]?.results?.[region];
  const trailer = m.videos?.results
    ?.filter(
      (v: any) =>
        v.site === "YouTube" && v.type === "Trailer" && videoId(v.key),
    )
    .sort((a: any, b: any) => Number(b.official) - Number(a.official))[0];
  const opposing = (list: Review[]) =>
    list.find(
      (r) =>
        r.quality_status === "verified" &&
        r.quote &&
        r.critic?.handle &&
        videoId(r.youtube_video_id),
    );
  const pro = opposing(yes),
    con = opposing(no);
  function take(r: Review) {
    const v = videoId(r.youtube_video_id),
      name = r.critic?.name || "Unknown channel";
    return (
      <article key={r.id} className="mx-take">
        <header>
          <AvatarPlain
            src={r.critic?.avatar_url}
            name={name}
            className="w-12 h-12"
          />
          <div>
            {r.critic?.handle ? (
              <a href={"/channel/" + encodeURIComponent(r.critic.handle)}>
                {name}
              </a>
            ) : (
              name
            )}
            <small>
              {r.posted_at &&
                new Date(r.posted_at).toLocaleDateString("en-IE", {
                  dateStyle: "medium",
                  timeZone: "UTC",
                })}
            </small>
          </div>
          <b
            className={
              r.recommend === null ? "" : r.recommend ? "recommend" : "pass"
            }
          >
            {r.recommend === null
              ? "Unscored"
              : r.recommend
                ? "Recommends"
                : "Skip it"}
          </b>
        </header>
        {r.quote && <blockquote>“{r.quote}”</blockquote>}
        {v && (
          <a
            className="mx-link"
            href={"https://www.youtube.com/watch?v=" + v}
            target="_blank"
            rel="noreferrer"
          >
            <Play size={14} fill="currentColor" />
            Watch the review
          </a>
        )}
      </article>
    );
  }
  function portrait(p: Person) {
    return (
      <a key={p.id} href={link(p, "Acting")}>
        <div>
          <Art path={p.profile_path} />
        </div>
        <strong>{p.name}</strong>
        <small>{p.character}</small>
      </a>
    );
  }
  return (
    <div className="mx-page">
      <div className="mx-wrap">
        <header className="mx-hero">
          <div className="mx-still">
            <Art wide path={m.backdrop_path || m.poster_path} />
          </div>
          <div className="mx-copy">
            <small>
              {[
                m.release_date?.slice(0, 4),
                m.genres?.map((g: any) => g.name).join(" / "),
                m.runtime ? m.runtime + " min" : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
            <h1>{displayMovieTitle(m.title)}</h1>
            {!!director.length && <p>Directed by {director}</p>}
            <a href="#reviews" className="mx-score">
              <b className={pct === null ? "" : getScoreTier(pct)}>
                {reviews.error
                  ? "Unavailable"
                  : pct === null
                    ? "Score pending"
                    : pct + "%"}
              </b>
              <span>
                {pct !== null && <strong>Critics recommend</strong>}
                {!reviews.error && (
                  <small>
                    {count} scored reviews ·{" "}
                    {pct === null
                      ? minimum + " needed"
                      : yes.length + " for / " + no.length + " against"}
                  </small>
                )}
              </span>
            </a>
            <nav>
              <a href="#reviews">Reviews ↓</a>
              <a href="#cast">Cast ↓</a>
              {trailer && (
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={"https://www.youtube.com/watch?v=" + trailer.key}
                >
                  ▶ Trailer
                </a>
              )}
            </nav>
          </div>
        </header>
        <section className="mx-info">
          <div>
            {m.overview && <p>{m.overview}</p>}
            {!!writers.length && <div>Writing credits · {writers}</div>}
          </div>
          <div>
            <small>Production budget</small>
            <strong>{money(m.budget)}</strong>
          </div>
          <div>
            <small>Worldwide box office</small>
            <strong>{money(m.revenue)}</strong>
          </div>
        </section>
        {pct !== null &&
          pct >= 40 &&
          pct <= 60 &&
          pro &&
          con &&
          pro.critic?.handle !== con.critic?.handle && (
            <section className="mx-clash">
              <h2>Clash of the Critics</h2>
              <div className="mx-pair">
                {take(pro)}
                {take(con)}
              </div>
            </section>
          )}
        <div className="mx-body">
          <section id="reviews">
            <h2>
              Critic <em>reviews</em>
            </h2>
            {reviews.error ? (
              <p>Reviews are temporarily unavailable.</p>
            ) : rows.length ? (
              <>
                <nav className="mx-tabs">
                  {Object.entries(choices).map(([k, list]) => (
                    <a
                      key={k}
                      aria-current={filter === k ? "page" : undefined}
                      href={
                        "?region=" +
                        region +
                        "&filter=" +
                        encodeURIComponent(k) +
                        "#reviews"
                      }
                    >
                      {k} ({list.length})
                    </a>
                  ))}
                </nav>
                {choices[filter]?.length ? (
                  choices[filter]?.map(take)
                ) : (
                  <p>No reviews in this filter.</p>
                )}
              </>
            ) : (
              <p>No critic reviews yet.</p>
            )}
          </section>
          <aside>
            <h2>
              Where to <em>watch</em>
            </h2>
            <form action={"/movie/" + id + "#watch"} id="watch">
              <select aria-label="Country" name="region" defaultValue={region}>
                {Object.entries(REGIONS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <button>Apply</button>
            </form>
            {["flatrate", "rent", "buy"].some((k) => providers?.[k]?.length) ? (
              ["flatrate", "rent", "buy"].map((k, i) =>
                providers[k]?.length ? (
                  <p key={k}>
                    <strong>{["Subscription", "Rent", "Buy"][i]}</strong>
                    {providers[k].map((p: any) => p.provider_name).join(", ")}
                  </p>
                ) : null,
              )
            ) : (
              <p>No viewing options listed for {REGIONS[region]}.</p>
            )}
            <small>
              Availability via{" "}
              {providers?.link ? (
                <a href={providers.link}>JustWatch</a>
              ) : (
                "JustWatch"
              )}{" "}
              / TMDB
            </small>
            <h2>
              Your <em>verdict</em>
            </h2>
            {votes.error ? (
              <p>Voting unavailable.</p>
            ) : (
              <CommunityVote
                movieId={Number(id)}
                initialVotes={votes.data ?? []}
              />
            )}
            {m.poster_path && (
              <div className="mx-poster">
                <Art path={m.poster_path} />
              </div>
            )}
          </aside>
        </div>
        {!!cast.length && (
          <section id="cast">
            <h2>Cast</h2>
            <div className="mx-posters">{cast.slice(0, 6).map(portrait)}</div>
            {cast.length > 6 && (
              <details>
                <summary>Full cast ({cast.length})</summary>
                <div className="mx-posters">{cast.slice(6).map(portrait)}</div>
              </details>
            )}
          </section>
        )}
        {!!m.recommendations?.results?.length && (
          <section>
            <h2>
              More to <em>explore</em>
            </h2>
            <Posters
              films={m.recommendations.results.slice(0, 6)}
              region={region}
            />
          </section>
        )}
      </div>
    </div>
  );
}
