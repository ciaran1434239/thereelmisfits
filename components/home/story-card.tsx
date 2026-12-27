import Link from 'next/link';
import { Play } from 'lucide-react';
import { Avatar } from '@/components/home/avatar';
import { ReviewArtwork } from '@/components/home/review-artwork';

interface StoryCardProps {
  href: `/movie/${number}`;
  image: string | null;
  youtubeVideoId?: string | null;
  title: string;
  verdict: boolean;
  snippet?: string | null;
  creator: { name: string; avatarUrl: string | null };
}

export function StoryCard({ href, image, youtubeVideoId, title, verdict, creator, snippet }: StoryCardProps) {
  const videoId = youtubeVideoId && /^[A-Za-z0-9_-]{11}$/.test(youtubeVideoId) ? youtubeVideoId : null;
  const videoUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : null;

  return (
    <article className="group flex min-w-0 flex-col text-[#111]">
      <Link href={href} aria-label={`Read reviews of ${title}`} className="relative block aspect-video overflow-hidden rounded-sm bg-[#eee]">
        <ReviewArtwork src={image} title={title} />
      </Link>
      <Link href={href} className="mt-3 block hover:underline underline-offset-2">
        <h3 title={title} className="min-h-[2.75em] line-clamp-2 text-base font-bold leading-snug tracking-tight sm:text-lg text-[#111]">{title}</h3>
      </Link>
      <div className="mt-2 flex items-center gap-2.5">
        <Avatar name={creator.name} src={creator.avatarUrl} size={32} />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-sm font-medium text-[#444]" title={creator.name}>{creator.name}</p>
          <p className={`mt-0.5 text-xs font-bold ${verdict ? 'text-[#16733b]' : 'text-[#bd2026]'}`}>{verdict ? 'Recommends' : 'Skips it'}</p>
        </div>
        {videoUrl && (
          <a href={videoUrl} target="_blank" rel="noopener noreferrer" aria-label={`Watch ${creator.name}'s review of ${title} on YouTube (new tab)`} title="Watch on YouTube" className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-[#ddd] px-2 py-1.5 text-xs font-semibold text-[#333] hover:border-[#C8201F] hover:text-[#C8201F]">
            <Play size={13} aria-hidden="true" fill="currentColor" /><span className="hidden sm:inline">Watch</span>
          </a>
        )}
      </div>
      {snippet && <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-[#444]">{snippet}</p>}
    </article>
  );
}
