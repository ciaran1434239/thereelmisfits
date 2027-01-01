const DAY = 86400000;
export type BoxOfficeFreshness = "current" | "archive" | "unavailable";

// week_of is a reporting date, not the timestamp of a verified import.
// A fortnight is a conservative display window for weekly figures.
export function boxOfficeFreshness(
  week: unknown,
  now = Date.now(),
): BoxOfficeFreshness {
  if (
    typeof week !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(week) ||
    !Number.isFinite(now)
  )
    return "unavailable";
  const date = Date.parse(week + "T00:00:00Z");
  if (
    !Number.isFinite(date) ||
    new Date(date).toISOString().slice(0, 10) !== week
  )
    return "unavailable";
  const today = Math.floor(now / DAY) * DAY;
  if (date > today) return "unavailable";
  return today - date <= 14 * DAY ? "current" : "archive";
}
