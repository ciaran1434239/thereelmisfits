import Image from 'next/image';

export function MisfitsMasthead() {
  return (
    <section className="mx-auto max-w-[848px] px-3 py-2 sm:px-6 sm:py-3" aria-labelledby="misfits-title">
      <h1 id="misfits-title" className="sr-only">The Reel Misfits</h1>
      {/* Experimental illustration; creator likenesses are not endorsements. */}
      <Image
        src="/brand/misfits-masthead.webp"
        width={2172}
        height={724}
        sizes="(max-width: 848px) 100vw, 800px"
        alt="A comic-book gang of film critics, with a squashed tomato. The Tomatometer is broken, trust the tube."
        priority
        className="block h-auto w-full"
      />
    </section>
  );
}

