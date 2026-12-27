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

export function VerdictCard({ item, image, compact = false }: { item: VerdictItem; image: string | null; compact?: boolean }) {
  // The creator's verdict and the aggregate recommendation rate are distinct.
  const recommendationRate = item.scoredCount > 0 ? Math.round(100 * item.recCount / item.scoredCount) : null;
  return (
    <StoryCard
      href={`/movie/${item.movieId}`}
      image={image}
      title={item.movieTitle}
      quote={quoteOf(item, 120)}
      verdict={item.recommend}
      youtubeVideoId={item.youtubeVideoId}
      recommendationRate={recommendationRate}
      compact={compact}
      creator={{ name: item.creatorName, avatarUrl: item.creatorAvatarUrl }}
      reviewCount={item.criticCount}
    />
  );
}

export async function VerdictsWall({ items }: { items: VerdictItem[] }) {
  if (items.length === 0) {
    return (
      <div className="py-20 text-center">
        <p className="text-2xl font-bold text-[#111]">Nothing here yet.</p>
        <p className="text-[15px] mt-2" style={{ color: '#555' }}>The critics haven&apos;t weighed in. Check back soon.</p>
      </div>
    );
  }

  const ids = [...new Set(items.filter(v => !v.youtubeVideoId || !/^[A-Za-z0-9_-]{11}$/.test(v.youtubeVideoId)).map(v => v.movieId))];
  const images = new Map(await Promise.all(ids.map(async id => [id, await fetchBackdrop(id)] as const)));

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-9">
      {items.map(item => <VerdictCard key={item.reviewId} item={item} image={images.get(item.movieId) ?? null} />)}
    </div>
  );
}
