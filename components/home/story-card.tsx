import Link from 'next/link';
import { ArrowUpRight, Play } from 'lucide-react';
import { Avatar } from '@/components/home/avatar';
import { ReviewArtwork } from '@/components/home/review-artwork';

interface StoryCardProps {
  href: `/movie/${number}`;
  image: string | null;
  youtubeVideoId?: string | null;
  title: string;
  quote?: string | null;
  verdict: boolean;
  creator: { name: string; avatarUrl: string | null };
  reviewCount: number;
  recommendationRate?: number | null;
}

export function StoryCard({ href, image, youtubeVideoId, title, quote, verdict, creator, reviewCount, recommendationRate }: StoryCardProps) {
  const videoId = youtubeVideoId && /^[A-Za-z0-9_-]{11}$/.test(youtubeVideoId) ? youtubeVideoId : null;
  const thumbnail = videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : image;
  const videoUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : null;
  const artwork = (
    <>
      <ReviewArtwork src={thumbnail} title={title} />
      {videoUrl && (
        <span className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-md bg-black/85 px-2.5 py-1.5 text-xs font-semibold text-white">
          <Play size={13} fill="currentColor" aria-hidden="true" /> Review
        </span>
      )}
    </>
  );

  return (
    <article className="flex min-w-0 flex-col gap-3 text-[#111]">
      {videoUrl ? (
        <a href={videoUrl} target="_blank" rel="noopener noreferrer" aria-label={`Watch ${creator.name}'s review of ${title} on YouTube (new tab)`} className="relative block aspect-video overflow-hidden rounded-lg bg-[#eee]">
          {artwork}
        </a>
      ) : (
        <Link href={href} aria-label={`Read reviews of ${title}`} className="relative block aspect-video overflow-hidden rounded-lg bg-[#eee]">
          {artwork}
        </Link>
      )}
      <div className="flex items-start gap-3">
        <Avatar name={creator.name} src={creator.avatarUrl} size={38} />
        <div className="min-w-0 flex-1">
          <Link href={href} className="block hover:underline underline-offset-2">
            <h3 className="text-[17px] font-bold leading-snug tracking-tight text-[#111]">{title}</h3>
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
            <span className="font-medium text-[#555]">{creator.name}</span>
            <span className={verdict ? 'font-bold text-[#16733b]' : 'font-bold text-[#bd2026]'}>{verdict ? 'Recommends' : 'Skips it'}</span>
          </div>
          {quote && <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#444]">{quote}</p>}
        </div>
      </div>
      <Link href={href} className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e5e5] pt-2.5 text-[13px] font-medium text-[#555] hover:text-[#111]">
        <span>
          {recommendationRate != null && <span className="font-bold text-[#111]">{recommendationRate}% recommend · </span>}
          {reviewCount} {reviewCount === 1 ? 'review' : 'reviews'}
        </span>
        <span className="inline-flex items-center gap-1">Film verdict <ArrowUpRight size={14} aria-hidden="true" /></span>
      </Link>
    </article>
  );
}
