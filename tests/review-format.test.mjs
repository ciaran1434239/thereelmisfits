import test from 'node:test';
import assert from 'node:assert/strict';
import { durationSeconds, isShortReview } from '../lib/data/review-format.ts';

test('duration supports stored clock times and YouTube durations', () => {
  assert.equal(durationSeconds('PT3M'), 180);
  assert.equal(durationSeconds('PT1H2M3S'), 3723);
  assert.equal(durationSeconds('03:01'), 181);
  assert.equal(durationSeconds('1:02:03'), 3723);
  assert.equal(durationSeconds(null), null);
  assert.equal(durationSeconds('unknown'), null);
});
test('exclude Shorts signals and short runtimes, retaining full reviews', () => {
  assert.equal(
    isShortReview({
      creatorName: 'Austin Burke',
      videoTitle: 'Jumanji: Open World (2026) Quick Review',
    }),
    true,
  );
  assert.equal(
    isShortReview({
      creatorName: 'Jeremy Jahns',
      videoTitle: 'Jumanji: Open World Movie Review',
      runtime: '7:32',
    }),
    false,
  );
  assert.equal(
    isShortReview({ creatorName: 'Other', videoTitle: 'Movie review #Shorts' }),
    true,
  );
  assert.equal(
    isShortReview({
      creatorName: 'Other',
      videoTitle: 'Short Cuts Movie Review',
    }),
    false,
  );
  assert.equal(isShortReview({ creatorName: 'Other', runtime: '3:00' }), true);
  assert.equal(isShortReview({ creatorName: 'Other' }, 181), false);
  assert.equal(isShortReview({ creatorName: 'Other' }, 150), true);
  assert.equal(isShortReview({ creatorName: 'Other' }), false);
});
