import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCritics, selectCritics } from '../lib/data/critic-roster.ts';

const now = Date.parse('2026-12-29T12:00:00Z');
const iso = (days) => new Date(now - days * 86400000).toISOString();
function rows(id, count, yes, recent = count) {
  return Array.from({ length: count }, (_, i) => ({
    movie_id: i + 1,
    title: 'Movie ' + (i + 1),
    backdrop: null,
    recommend: i < yes,
    posted_at: iso(i < recent ? i : 100 + i),
    creator: { id, name: 'Critic ' + id, handle: id, avatarUrl: null },
    reviewId: id + '-' + i,
    youtubeVideoId: '12345678901',
  }));
}
test('critic rates count only scored film reviews and latest scored verdict', () => {
  const votes = rows('a', 25, 5, 3);
  votes.push({
    ...votes[0],
    recommend: null,
    posted_at: iso(0),
    title: 'Unscored',
  });
  votes.push({ ...votes[0], creator: null });
  const [a] = summarizeCritics(votes, now);
  assert.deepEqual([a.count, a.yes, a.pct, a.recent], [25, 5, 20, 3]);
  assert.equal(a.latest.movieTitle, 'Movie 1');
  assert.equal(a.latest.recommend, true);
});
test('choose six distinct eligible critics, truthful extremes and recent activity', () => {
  const roster = selectCritics(
    summarizeCritics(
      [
        ...rows('low', 25, 5, 3),
        ...rows('high', 40, 36, 15),
        ...rows('active', 50, 30, 40),
        ...rows('fourth', 30, 20, 30),
        ...rows('fifth', 30, 15, 20),
        ...rows('sixth', 30, 19, 19),
        ...rows('seventh', 30, 20, 2),
        ...rows('small', 19, 0, 19),
        ...rows('inactive', 30, 0, 0),
      ],
      now,
    ),
  );
  assert.equal(roster.length, 6);
  assert.equal(new Set(roster.map((c) => c.id)).size, 6);
  assert.deepEqual(
    roster.slice(0, 3).map((c) => [c.id, c.tag]),
    [
      ['low', 'Hardest to please'],
      ['high', 'Most generous'],
      ['active', 'Most active lately'],
    ],
  );
  assert.equal(
    roster.some((c) => ['small', 'inactive'].includes(c.id)),
    false,
  );
});
test('no fabricated superlative for a lone eligible channel', () => {
  const [critic] = selectCritics(summarizeCritics(rows('only', 25, 25), now));
  assert.notEqual(critic.tag, 'Hardest to please');
  assert.notEqual(critic.tag, 'Most generous');
  assert.notEqual(critic.tag, 'Most active lately');
});

test('weekly picks contain genuine recent recommends and exclude previously displayed movies', async () => {
  const { weeklyCriticPicks } = await import('../lib/data/critic-roster.ts');
  const pool = [...rows('a',25,20), ...rows('b',25,15)];
  const chosen = weeklyCriticPicks(pool,now,new Set([1,2]));
  assert.ok(chosen);
  assert.ok(chosen.picks.every(p=>p.recommend===true && p.movie_id>2 && p.creator.id===chosen.critic.id));
  assert.equal(weeklyCriticPicks(pool,now,new Set([1,2])).critic.id,chosen.critic.id);
});

test('launch week prefers an eligible known critic; later selection is stable and rotating', async () => {
  const { weeklyCriticPicks } = await import('../lib/data/critic-roster.ts');
  const pool = [...rows('a',25,20), ...rows('jeremyjahns',25,15)];
  const launch = Date.parse('2026-12-30T12:00:00Z');
  assert.equal(weeklyCriticPicks(pool,launch,new Set()).critic.handle,'jeremyjahns');
  assert.equal(weeklyCriticPicks(pool,launch+7*86400000,new Set()).critic.handle,'a');
});

test('weekly picks do not feature an older recommendation superseded by a skip', async () => {
  const { weeklyCriticPicks } = await import('../lib/data/critic-roster.ts');
  const pool = rows('a',25,20);
  pool.push({...pool[0], reviewId:'z-later', recommend:false});
  assert.ok(weeklyCriticPicks(pool,now,new Set()).picks.every(v=>v.movie_id!==1));
});
