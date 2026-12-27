import Link from 'next/link';
import { TicketStub } from '@/components/ui/ticket-stub';
import { Avatar } from '@/components/home/avatar';

interface StoryCardProps {
  href: any;
  image: string | null;
  title: string;
  quote?: string | null;
  verdict: boolean;
  creator: { name: string; avatarUrl: string | null };
  reviewCount: number;
}

export function StoryCard({ href, image, title, quote, verdict, creator, reviewCount }: StoryCardProps) {
  return (
    <article className="group flex flex-col h-full">
      <Link href={href} className="relative block overflow-hidden" style={{ aspectRatio: '16/9', background: '#222' }}>
        {image && <img src={image} alt="" className="absolute inset-0 w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]" />}
        <span className="absolute bottom-3 left-3"><TicketStub admit={verdict} size="lg" className="transition-transform group-hover:rotate-0 group-hover:scale-105" /></span>
      </Link>
      <Link href={href} className="mt-4">
        <h3 className="font-display uppercase group-hover:underline decoration-4 underline-offset-4" style={{ fontSize: 'clamp(2rem, 2.6vw, 2.5rem)', lineHeight: 0.95, color: '#111' }}>
          {title}
        </h3>
      </Link>
      <p className="mt-2 text-[16px] font-semibold leading-snug line-clamp-3 min-h-[3.7rem]" style={{ color: '#333' }}>
        {quote ? <>&ldquo;{quote}&rdquo;</> : null}
      </p>
      <div className="mt-auto pt-4 flex items-center gap-2 text-[13px] font-semibold" style={{ color: '#111' }}>
        <Avatar name={creator.name} src={creator.avatarUrl} size={24} />
        <span className="truncate">{creator.name}</span>
        <span className="shrink-0" style={{ color: '#666' }}>· {reviewCount} {reviewCount === 1 ? 'review' : 'reviews'}</span>
      </div>
    </article>
  );
}
