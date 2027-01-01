import { redirect } from "next/navigation";
// One canonical film directory; do not expose the old homepage widgets and legacy score rules.
export default function MoviesPage() {
  redirect("/reviews?type=movie");
}
