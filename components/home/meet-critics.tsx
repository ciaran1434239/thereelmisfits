import Link from "next/link";
import { Avatar } from "./avatar";
import { CRITIC_MINIMUM, type FeaturedCritic } from "@/lib/data/critic-roster";
import { getScoreTier } from "@/lib/utils/score-tier";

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
          <Link href="/channels">
            Meet the <em>critics</em>
          </Link>
        </h2>
        <Link className="text-link" href="/channels">
          See all
        </Link>
      </div>
      <p className="roster-note">
        Active in the last 90 days · Rates from {CRITIC_MINIMUM}+ all-time
        scored movie reviews
      </p>
      <div className="critic-roster">
        {critics.map((c) => {
          return (
            <article className="roster-card" key={c.id}>
              <Link
                className="roster-identity"
                href={
                  c.handle
                    ? `/channel/${encodeURIComponent(c.handle)}`
                    : "/channels"
                }
              >
                <div className="roster-portrait">
                  <Avatar size={96} src={c.avatarUrl} name={c.name} />
                </div>
                <h3>{c.name}</h3>
              </Link>
              {c.tag && (
                <div className="roster-tag">
                  <span>{c.tag}</span>
                </div>
              )}
              <div className={"roster-rate " + getScoreTier(c.pct)}>
                <strong>{c.pct}%</strong> <span>recommend</span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
