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
  creator: { name: string; avatarUrl: string | null };
}

export function StoryCard({ href, image, youtubeVideoId, title, verdict, creator }: StoryCardProps) {
  const videoId = youtubeVideoId && /^[A-Za-z0-9_-]{11}$/.test(youtubeVideoId) ? youtubeVideoId : null;
  const videoUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : null;

  return (
    <article className="group min-w-0 text-[#111]">
      <Link href={href} aria-label={`Read reviews of ${title}`} className="relative block aspect-video overflow-hidden rounded-sm bg-[#eee]">
        <ReviewArtwork src={image} title={title} />
      </Link>
      <Link href={href} className="mt-2.5 block hover:underline underline-offset-2">
        <h3 className="text-[17px] font-bold leading-tight tracking-tight text-[#111]">{title}</h3>
      </Link>
      <div className="mt-2 flex items-center gap-2">
        <Avatar name={creator.name} src={creator.avatarUrl} size={27} />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-xs font-medium text-[#555]" title={creator.name}>{creator.name}</p>
          <p className={`mt-0.5 text-xs font-bold ${verdict ? 'text-[#16733b]' : 'text-[#bd2026]'}`}>{verdict ? 'Recommends' : 'Skips it'}</p>
        </div>
        {videoUrl && (
          <a href={videoUrl} target="_blank" rel="noopener noreferrer" aria-label={`Watch ${creator.name}'s review of ${title} on YouTube (new tab)`} title="Watch on YouTube" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#555] hover:bg-[#f1f1f1] hover:text-[#C8201F]">
            <Play size={16} aria-hidden="true" />
          </a>
        )}
      </div>
    </article>
  );
}
