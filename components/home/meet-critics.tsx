import Link from 'next/link';
import { Avatar } from './avatar';
import { CRITIC_MINIMUM, type FeaturedCritic } from '@/lib/data/critic-roster';
import { videoId } from '@/lib/data/home-rules';
import { getScoreTier } from '@/lib/utils/score-tier';

export function MeetCritics({ critics }: { critics: FeaturedCritic[] }) {
  if (!critics.length) return null;
  return (
    <section
      className="meet-critics"
      id="meet-critics"
      aria-labelledby="meet-critics-title"
    >
      <div className="section-heading">
        <h2 id="meet-critics-title">
          Meet the <em>critics</em>
        </h2>
        <Link className="text-link" href="/channels">
          All critics
        </Link>
      </div>
      <p className="roster-note">
        Active in the last 90 days · Rates from {CRITIC_MINIMUM}+ all-time
        scored movie reviews
      </p>
      <div className="critic-roster">
        {critics.map((c) => {
          const latest = c.latest;
          const video = videoId(latest?.youtubeVideoId ?? null);
          return (
            <article className="roster-card" key={c.id}>
              <Link
                className="roster-identity"
                href={
                  c.handle
                    ? `/channel/${encodeURIComponent(c.handle)}`
                    : '/channels'
                }
              >
                <div className="roster-portrait">
                  <Avatar size={96} src={c.avatarUrl} name={c.name} />
                </div>
                <h3>{c.name}</h3>
              </Link>
              <div className="roster-tag">{c.tag && <span>{c.tag}</span>}</div>
              <div className={'roster-rate ' + getScoreTier(c.pct)}>
                <strong>{c.pct}%</strong> <span>recommend</span>
              </div>
              <p className="roster-count">{c.count} scored reviews</p>
              {latest && (
                <a
                  className="roster-latest"
                  href={
                    video
                      ? 'https://www.youtube.com/watch?v=' + video
                      : '/movie/' + latest.movieId
                  }
                  target={video ? '_blank' : undefined}
                  rel="noopener noreferrer"
                  aria-label={
                    (video ? 'Watch ' : 'See ') +
                    c.name +
                    ': ' +
                    latest.movieTitle +
                    ', ' +
                    (latest.recommend ? 'recommends' : 'skips it')
                  }
                >
                  <span className="roster-latest-label">Latest verdict</span>
                  <span
                    className={
                      'verdict-tag ' +
                      (latest.recommend ? 'positive' : 'negative')
                    }
                  >
                    {latest.recommend ? 'Recommends' : 'Skips it'}
                  </span>
                  <strong>{latest.movieTitle}</strong>
                </a>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
