// Run with node --experimental-strip-types --test tests/home-rules.test.mjs (Node 22.6+).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  headline,
  charts,
  summarize,
  excerptScore,
  videoId,
} from '../lib/data/home-rules.ts';

test('headline boundaries and low-volume exceptions', () => {
  for (const [bounds, expected] of [
    [[0], 'Not one like: Film'],
    [[1, 24], 'Dead on upload: Film'],
    [[25, 39], 'Thumbs down for Film'],
    [[40, 59], 'Film breaks the comments section'],
    [[60, 74], 'Thumbs up for Film'],
    [[75, 99], 'Smash that like button: Film'],
    [[100], 'Zero dislikes: Film'],
  ])
    for (const pct of bounds) {
      assert.equal(headline('Film', pct, 5), expected);
      assert.equal(
        headline('Film', pct, 4),
        'Early verdicts: Film',
      );
    }
});
const now = Date.parse('2026-12-28T12:00:00Z');
function votes(id, count, yes, month = count) {
  return Array.from({ length: count }, (_, i) => ({
    movie_id: id,
    title: 'Film ' + id,
    backdrop: null,
    posted_at: new Date(now - (i < month ? 0 : 31) * 86400000).toISOString(),
    recommend: i < yes,
  }));
}
test('all-time votes and rolling month stay separate and exclude unscored reviews', () => {
  const rows = votes(1, 20, 7, 19);
  rows.push({ ...rows[0], recommend: null });
  const [film] = summarize(rows, now);
  assert.deepEqual([film.count, film.month, film.pct], [20, 19, 35]);
});
test('Best reviewed ranks all eligible movies before limiting and leaves distinct picks', () => {
  const data = summarize(
    [
      votes(1, 20, 7),
      votes(2, 7, 6),
      votes(3, 7, 5),
      votes(4, 11, 8),
      votes(5, 5, 4),
      votes(6, 4, 3),
      votes(7, 10, 7),
      votes(8, 3, 3),
      votes(9, 6, 4),
    ].flat(),
    now,
  );
  const { best, picks, hero } = charts(data);
  assert.equal(hero.id, 1);
  assert.deepEqual(
    best.map((f) => f.id),
    [2, 5, 4, 3, 7],
  );
  assert.deepEqual(
    picks.map((f) => f.id),
    [],
  );
});
test('Clash excludes hero, sparse results and out-of-range scores', () => {
  const data = summarize(
    [
      votes(1, 21, 12),
      votes(2, 4, 2),
      votes(3, 5, 2),
      votes(4, 5, 3),
      votes(5, 10, 5),
      votes(6, 10, 7),
    ].flat(),
    now,
  );
  const { hero, clash } = charts(data);
  assert.equal(hero.id, 1);
  assert.deepEqual(
    clash.map((f) => f.id),
    [5, 3, 4],
  );
  assert.equal(
    charts(data, 4).clash.some((f) => f.id === 4),
    false,
  );
});
test('reject invalid links, promotional text and the weak sample quote', () => {
  assert.equal(videoId('12345678901'), '12345678901');
  assert.equal(videoId('bad link'), null);
  assert.equal(excerptScore('I did enjoy myself. I had a good time.'), 0);
  assert.equal(excerptScore('Please subscribe to my review channel.'), 0);
  assert.ok(excerptScore('The ending was spectacular!') > 0);
});

test('Best reviewed requires five scored votes and breaks equal-score ties by review count', () => {
  const data = summarize(
    [
      votes(1, 4, 4),
      votes(2, 5, 5),
      votes(3, 8, 8),
      votes(4, 6, 6),
      votes(5, 10, 7),
    ].flat(),
    now,
  );
  assert.deepEqual(
    charts(data).best.map((f) => f.id),
    [3, 4, 2, 5],
  );
});
test('positive excerpt ranking favors enthusiasm over qualified praise without changing negative ranking', () => {
  const strong =
    "It's a big old yes from me. I'm just in awe of what Denis has pulled off with this trilogy.";
  const qualified =
    'The performance is brilliant but this is the weakest of the trilogy.';
  assert.ok(excerptScore(strong, true) > excerptScore(qualified, true));
  assert.equal(excerptScore(qualified, false), excerptScore(qualified));
});

test('Best reviewed uses actual 90-day votes and counts, while film scores stay all time', () => {
  const older = new Date(now - 91 * 86400000).toISOString();
  const recent = new Date(now - 90 * 86400000).toISOString();
  const rows = [
    ...votes(1, 5, 5).map((v) => ({ ...v, posted_at: recent })),
    ...votes(1, 5, 0).map((v) => ({ ...v, posted_at: older })),
    ...votes(2, 20, 20).map((v) => ({ ...v, posted_at: older })),
    ...votes(2, 4, 4),
    ...votes(3, 10, 10).map((v) => ({ ...v, posted_at: older })),
    ...votes(3, 5, 3),
    { ...votes(2, 1, 1)[0], posted_at: new Date(now + 86400000).toISOString() },
    { ...votes(2, 1, 1)[0], recommend: null },
  ];
  const films = summarize(rows, now);
  const { best } = charts(films);
  assert.deepEqual(
    best.map((f) => [f.id, f.recentCount, f.recentPct, f.count, f.pct]),
    [[1, 5, 100, 10, 50]],
  );
  assert.equal(films.find((f) => f.id === 2).recentCount, 4);
  assert.equal(films.find((f) => f.id === 3).recentPct, 60);
});

test('movie page kicker is separate from the film title', async () => {
  const {verdictKicker}=await import('../lib/data/home-rules.ts');
  assert.equal(verdictKicker(84,19),'Smash that like button');
  assert.equal(verdictKicker(55,8),'Comments section broken');
  assert.equal(verdictKicker(100,4),'Early verdicts');
});
