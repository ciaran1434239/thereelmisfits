import { getVerdictsFeed, type VerdictFilter, type VerdictItem } from '@/lib/data/verdicts-feed';

export type Availability = 'all' | 'cinemas' | 'new' | 'streaming';

export interface DiscoveryFilm extends VerdictItem {
  artwork: string | null;
  genres: number[];
  releaseDate: string | null;
  keywords: string[];
  streamingInRegion?: boolean;
}

interface TmdbResult {
  id?: number;
  backdrop_path?: string | null;
  poster_path?: string | null;
  release_date?: string;
  genres?: { id: number; name: string }[];
  keywords?: { keywords?: { name: string }[] };
  "watch/providers"?: { results?: Record<string, { flatrate?: unknown[] }> };
}

interface TmdbList {
  results?: { id: number }[];
}

const KEY = process.env.TMDB_API_KEY;
// The existing cinema rows use GB. Label the region explicitly instead of
// pretending that prices or availability apply everywhere.
export const AVAILABILITY_REGION = 'GB';
export const AVAILABILITY_REGION_LABEL = 'UK';

export function filmArtwork(path: string | null | undefined, size: 'w1280' | 'w780' | 'w500' = 'w780') {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//')
    ? `https://image.tmdb.org/t/p/${size}${path}`
    : null;
}

async function tmdb<T>(path: string): Promise<T | null> {
  if (!KEY) return null;
  const sep = path.includes('?') ? '&' : '?';
  try {
    const res = await fetch(`https://api.themoviedb.org/3/${path}${sep}api_key=${encodeURIComponent(KEY)}&language=en-US`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? await res.json() as T : null;
  } catch {
    return null;
  }
}

async function details(item: VerdictItem): Promise<DiscoveryFilm> {
  const d = await tmdb<TmdbResult>(`movie/${item.movieId}?append_to_response=keywords,watch/providers`);
  return {
    ...item,
    artwork: filmArtwork(d?.backdrop_path) ?? filmArtwork(item.movieBackdropPath) ?? filmArtwork(d?.poster_path, 'w500'),
    genres: Array.isArray(d?.genres) ? d.genres.map(g => g.id) : [],
    releaseDate: d?.release_date || null,
    streamingInRegion: !!d?.["watch/providers"]?.results?.[AVAILABILITY_REGION]?.flatrate?.length,
    keywords: Array.isArray(d?.keywords?.keywords) ? d.keywords.keywords.map(k => k.name.toLowerCase()) : [],
  };
}

export async function getDiscoveryFilms(filter: VerdictFilter = 'all', exclude: number[] = []): Promise<DiscoveryFilm[]> {
  const films = await getVerdictsFeed(filter, 60, exclude);
  // Cap concurrency; TMDB responses are cached for an hour. One details
  // request supplies the artwork, release date, genres, keywords and subscription availability.
  const enriched: DiscoveryFilm[] = [];
  for (let i = 0; i < films.length; i += 15) {
    enriched.push(...await Promise.all(films.slice(i, i + 15).map(details)));
  }
  return enriched;
}

export async function getAvailabilityIds(availability: Availability): Promise<Set<number> | null> {
  if (availability !== 'cinemas') return null;
  const path = `movie/now_playing?region=${AVAILABILITY_REGION}`;
  const first = await tmdb<TmdbList & {total_pages?:number}>(`${path}&page=1`);
  const count = Math.min(10, first?.total_pages ?? 1);
  const pages = [first, ...await Promise.all(Array.from({ length: Math.max(0, count-1) }, (_,i) => tmdb<TmdbList>(`${path}&page=${i+2}`)))];
  return new Set(pages.flatMap(p => Array.isArray(p?.results) ? p.results.map(m => m.id) : []));
}

export function matchesAvailability(film: DiscoveryFilm, availability: Availability, ids: Set<number> | null, now = new Date()): boolean {
  if (availability === 'all') return true;
  if (availability === 'streaming') return film.streamingInRegion === true;
  if (availability === 'new') {
    if (!film.releaseDate) return false;
    const date = new Date(film.releaseDate + 'T12:00:00Z').getTime();
    return Number.isFinite(date) && date <= now.getTime() && date >= now.getTime() - 90 * 86_400_000;
  }
  return ids?.has(film.movieId) ?? false;
}

export interface GenreShelf {
  title: string;
  href: string;
  films: DiscoveryFilm[];
}

type GenreRule = { title: string; href: string; matches: (f: DiscoveryFilm) => boolean };
const has = (id: number) => (f: DiscoveryFilm) => f.genres.includes(id);
export function isSuperhero(keywords: string[]): boolean {
  return keywords.some(k => /\bsuper[ -]?hero(?:es)?\b|\bsupervillain\b/.test(k.toLowerCase()));
}

const genreRules: GenreRule[] = [
  { title: 'Horror', href: '/reviews?type=movie&genre=Horror', matches: has(27) },
  { title: 'Superhero films', href: '/reviews?type=movie&keyword=superhero', matches: f => isSuperhero(f.keywords) },
  { title: 'Science fiction', href: '/reviews?type=movie&genre=Science%20Fiction', matches: has(878) },
  { title: 'Fantasy', href: '/reviews?type=movie&genre=Fantasy', matches: has(14) },
  { title: 'Action', href: '/reviews?type=movie&genre=Action', matches: has(28) },
  { title: 'Comedy', href: '/reviews?type=movie&genre=Comedy', matches: has(35) },
  { title: 'Drama', href: '/reviews?type=movie&genre=Drama', matches: has(18) },
];

export function buildGenreShelves(films: DiscoveryFilm[], excluded: Set<number>): { shelves: GenreShelf[]; used: Set<number> } {
  const used = new Set(excluded);
  const shelves: GenreShelf[] = [];
  for (const rule of genreRules) {
    const selected = films.filter(f => !used.has(f.movieId) && rule.matches(f)).slice(0, 3);
    // Don't present an empty section or an isolated thumbnail.
    if (selected.length < 2) continue;
    selected.forEach(f => used.add(f.movieId));
    shelves.push({ title: rule.title, href: rule.href, films: selected });
  }
  return { shelves, used };
}

export async function homeArtwork(movieId:number,backdrop:string|null,hero=false){
 const path=backdrop || (await tmdb<TmdbResult>('movie/'+movieId))?.backdrop_path;
 return filmArtwork(path,hero?'w1280':'w780');
}

export async function watchSelection<T extends {id:number}>(films:T[],tab:Availability,limit=8){
 if(tab==='all')return films.slice(0,limit);
 if(tab==='cinemas'){
   const ids=await getAvailabilityIds(tab);
   return films.filter(f=>ids?.has(f.id)).slice(0,limit);
 }
 const selected:T[]=[];
 const now=Date.now();
 for(let i=0;i<Math.min(60,films.length)&&selected.length<limit;i+=12){
   const batch=films.slice(i,i+12);
   const matches=await Promise.all(batch.map(async f=>{
     const d=await tmdb<TmdbResult>('movie/'+f.id+'?append_to_response=keywords,watch/providers');
     if(tab==='streaming')return !!d?.['watch/providers']?.results?.[AVAILABILITY_REGION]?.flatrate?.length;
     const date=Date.parse(d?.release_date??'');
     return date<=now && date>=now-90*86400000;
   }));
   selected.push(...batch.filter((_,index)=>matches[index]));
 }
 return selected.slice(0,limit);
}
