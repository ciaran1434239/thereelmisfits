import { Art, details, Posters, type Credit } from "@/components/movie/explore";
import { visitorRegion } from "@/lib/data/home-discovery";
export default async function Person({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ region?: string; role?: string }>;
}) {
  const { id } = await params,
    q = await searchParams,
    region = await visitorRegion(q.region);
  const p = await details("person", id);
  const cast: Credit[] = p.movie_credits?.cast ?? [],
    crew: Credit[] = p.movie_credits?.crew ?? [];
  const groups: Record<string, Credit[]> = {
    Acting: cast,
    Directing: crew.filter((c) => c.job === "Director"),
    Writing: crew.filter((c) => c.department === "Writing"),
    Other: crew.filter(
      (c) => c.job !== "Director" && c.department !== "Writing",
    ),
  };
  const roles = Object.keys(groups).filter((k) => groups[k]?.length);
  const role = roles.find((k) => k === q.role) ?? roles[0];
  const movies = new Map<number, Credit>();
  for (const f of role ? (groups[role] ?? []) : []) {
    const old = movies.get(f.id);
    movies.set(
      f.id,
      old
        ? {
            ...old,
            job: [...new Set([old.job, f.job].filter(Boolean))].join(", "),
          }
        : f,
    );
  }
  const films = [...movies.values()].sort((a, b) =>
    (b.release_date ?? "").localeCompare(a.release_date ?? ""),
  );
  return (
    <div className="mx-page">
      <div className="mx-wrap">
        <a className="mx-link" href={"/?region=" + region}>
          ← The Reel Misfits
        </a>
        <header className="mx-bio">
          <div>
            <Art path={p.profile_path} />
          </div>
          <div>
            <small>
              {[p.known_for_department, p.place_of_birth]
                .filter(Boolean)
                .join(" · ")}
            </small>
            <h1>{p.name}</h1>
            {p.biography && (
              <>
                <p>{p.biography.split("\n")[0]}</p>
                {p.biography.includes("\n") && (
                  <details>
                    <summary>Full biography</summary>
                    <p>{p.biography.slice(p.biography.indexOf("\n"))}</p>
                  </details>
                )}
              </>
            )}
          </div>
        </header>
        <section id="films">
          <h2>Filmography</h2>
          <nav className="mx-tabs">
            {roles.map((k) => (
              <a
                key={k}
                aria-current={role === k ? "page" : undefined}
                href={"?region=" + region + "&role=" + k + "#films"}
              >
                {k}
              </a>
            ))}
          </nav>
          {films.length ? (
            <Posters films={films} region={region} />
          ) : (
            <p>No movie credits available.</p>
          )}
        </section>
      </div>
    </div>
  );
}
