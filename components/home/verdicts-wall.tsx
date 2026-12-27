import { StoryCard } from '@/components/home/story-card';
import { fetchBackdrop } from '@/lib/data/tmdb-poster';
import type { VerdictItem } from '@/lib/data/verdicts-feed';

export function formatDate(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return `${diff} days ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function quoteOf(item: VerdictItem, max = 160): string | null {
  const t = item.verdictShort ?? item.snippet;
  if (!t) return null;
  return t.length > max ? t.slice(0, max).trimEnd() + '…' : t;
}

export function VerdictCard({ item, image, featured = false }: { item: VerdictItem; image: string | null; featured?: boolean }) {
  return (
    <StoryCard
      href={`/movie/${item.movieId}`}
      image={image}
      title={item.movieTitle}
      verdict={item.recommend}
      snippet={featured ? quoteOf(item, 180) : null}
      youtubeVideoId={item.youtubeVideoId}
      creator={{ name: item.creatorName, avatarUrl: item.creatorAvatarUrl }}
    />
  );
}

export async function VerdictsWall({ items, featured = false }: { items: VerdictItem[]; featured?: boolean }) {
  if (items.length === 0) {
    return (
      <div className="py-20 text-center">
        <p className="text-2xl font-bold text-[#111]">Nothing here yet.</p>
        <p className="text-[15px] mt-2" style={{ color: '#555' }}>The critics haven&apos;t weighed in. Check back soon.</p>
      </div>
    );
  }

  const ids = [...new Set(items.map(v => v.movieId))];
  const images = new Map(await Promise.all(ids.map(async id => [id, await fetchBackdrop(id)] as const)));

  return (
    <div className={featured ? "grid grid-cols-1 gap-6 md:grid-cols-3 lg:gap-7" : "grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-4 sm:gap-x-6"}>
      {items.map(item => <VerdictCard key={item.reviewId} item={item} image={images.get(item.movieId) ?? null} featured={featured} />)}
    </div>
  );
}
