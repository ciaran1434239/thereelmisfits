import Link from "next/link";
export const metadata = { title: "About & how we score" };

export default function About() {
  return (
    <div className="bg-[#F8F5EE] text-[#191919] min-h-[65vh] px-5 py-12 sm:py-16">
      <article className="max-w-3xl mx-auto">
        <h1 className="text-4xl sm:text-5xl font-black mb-6">
          Trust the <span className="text-[#c8201f]">tube.</span>
        </h1>
        <p className="text-xl leading-relaxed mb-8">
          The Reel Misfits brings together movie criticism from YouTube. Find
          out which films critics recommend, where opinions clash, and watch the
          original reviews to make up your own mind.
        </p>
        <h2 className="text-2xl font-black mt-8 mb-3">How the score works</h2>
        <p className="leading-relaxed">
          The percentage is the share of counted critics who recommend a title,
          not an average of star ratings. We count the latest eligible binary
          verdict per channel and film. A score appears only when at least five
          distinct critics have a counted verdict. Mixed and unscored opinions
          are not negative votes.
        </p>
        <h2 className="text-2xl font-black mt-8 mb-3">
          The original review matters
        </h2>
        <p className="leading-relaxed">
          We use automated analysis to help identify the title, verdict and an
          excerpt of a review. Extraction can make mistakes. New reviews are
          checked before publication; older entries are still being audited.
          Follow the links to the original videos for the full opinion and
          context.
        </p>
        <h2 className="text-2xl font-black mt-8 mb-3">TV is different</h2>
        <p className="leading-relaxed">
          A season, an episode and a whole series are separate targets. Their
          verdicts must not be pooled into one series rating. Series scores
          remain pending until enough eligible verified whole-series reviews
          exist.
        </p>
        <h2 className="text-2xl font-black mt-8 mb-3">Film information</h2>
        <p className="leading-relaxed mb-8">
          Film and television metadata comes from TMDB. Regional streaming
          information is provided through JustWatch via TMDB and may change.
        </p>
        <Link
          href="/reviews?type=movie"
          className="font-bold text-[#c8201f] underline"
        >
          Browse movie reviews
        </Link>
      </article>
    </div>
  );
}
