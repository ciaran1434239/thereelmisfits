import { isEditorialListId } from "./editorial-list-id.ts";

function optionalText(value: unknown, limit: number): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || value.length > limit) throw Error("Invalid text field");
  return value.trim() || null;
}

function safeImage(value: unknown): string | null {
  const url = optionalText(value, 2048);
  if (!url) return null;
  if (!/^https?:\/\//i.test(url)) throw Error("Invalid image URL");
  return url;
}

export function editorialSaveArgs(body: Record<string, unknown>) {
  if (!isEditorialListId(body.id)) throw Error("Invalid list ID");
  const title = optionalText(body.title, 300);
  if (!title) throw Error("Title required");
  if (typeof body.is_featured !== "boolean" || typeof body.publish !== "boolean") throw Error("Invalid save options");
  if (!Array.isArray(body.category_tags) || body.category_tags.length > 20 ||
      body.category_tags.some(t => typeof t !== "string" || !t.trim() || t.length > 40)) throw Error("Invalid category tags");
  if (!Array.isArray(body.entries) || body.entries.length > 100) throw Error("Invalid list entries");
  const entries = [];
  for (const raw of body.entries) {
    if (!raw || typeof raw !== "object" || typeof raw.movieTitle !== "string") throw Error("Invalid list entry");
    const movieTitle = optionalText(raw.movieTitle, 300);
    if (!movieTitle) continue;
    const movieId = raw.movieId ?? null;
    if (movieId !== null && (!Number.isInteger(movieId) || movieId <= 0 || movieId > 2147483647)) throw Error("Invalid movie ID");
    const path = optionalText(raw.moviePosterPath, 2048);
    const posterUrl = path?.startsWith("/") ? safeImage("https://image.tmdb.org/t/p/w185" + path) : safeImage(path);
    entries.push({
      rank: entries.length + 1, title: movieTitle, year: optionalText(raw.movieYear, 40),
      poster_url: posterUrl, quote: optionalText(raw.oneLiner, 500),
      movie_id: movieId, custom_image_url: safeImage(raw.customImageUrl),
    });
  }
  if (body.publish && !entries.length) throw Error("Add at least one entry before publishing");
  return {
    p_id: body.id, p_title: title, p_subtitle: optionalText(body.subtitle, 1000),
    p_image_url: safeImage(body.image_url), p_tags: body.category_tags,
    p_featured: body.is_featured, p_entries: entries, p_publish: body.publish,
  };
}
