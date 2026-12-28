import Image from 'next/image';

export function MisfitsMasthead() {
  return (
    <section className="mx-auto w-[88%] max-w-[608px] py-1.5" aria-labelledby="misfits-title">
      <span id="misfits-title" className="sr-only">The Reel Misfits</span>
      {/* Experimental illustration; creator likenesses are not endorsements. */}
      <Image
        src="/brand/misfits-masthead.webp"
        width={2172}
        height={724}
        sizes="(max-width: 690px) 88vw, 608px"
        alt="A comic-book gang of film critics, with a squashed tomato. The Tomatometer is broken, trust the tube."
        priority
        className="block h-auto w-full mix-blend-multiply"
      />
    </section>
  );
}

