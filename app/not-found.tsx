import Link from "next/link";
export default function NotFound() {
  return (
    <section className="bg-[#F8F5EE] text-[#191919] min-h-[55vh] px-5 py-20">
      <div className="max-w-xl mx-auto">
        <h1 className="text-4xl font-black mb-4">Lost in the credits?</h1>
        <p className="mb-6">
          We couldn't find that page or title. Try browsing the catalogue or
          return to the homepage.
        </p>
        <div className="flex flex-wrap gap-5 font-bold text-[#c8201f]">
          <Link href="/reviews?type=movie" className="underline">
            Browse movies
          </Link>
          <Link href="/" className="underline">
            Back home
          </Link>
        </div>
      </div>
    </section>
  );
}
