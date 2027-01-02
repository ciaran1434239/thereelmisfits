# Critic roster coverage — 2 January 2027

Read-only live database snapshot, about 17:37 UTC. The roster contains
83 review channels, including 41 enrolled today. 40 have at least one
stored eligible film verdict, 28 have eligible film verdicts posted in the
last 30 days, and two have a latest verified film verdict. None of the
41 newly enrolled channels has a stored eligible film verdict yet.

The snapshot had 2,921 eligible film review rows (2,920 distinct
critic/film pairs), including just two latest verified votes. There were
132 recent eligible film rows, two pending film rows, and 803 legacy TV
rows but no verified TV rows in the review-channel roster. These are
database coverage measures, not an independent evaluation of quote or
verdict accuracy.

Scheduled discovery tables contain no scan checkpoints or persisted
discovered sources. The most recent run recorded the old worker's
unvisited-in-scan metric, not the persistent-queue and per-window
selection counts added in the newer code. Thus the new worker has not
yet been observed running on the Mac. Do not infer that the new channels
lack recent uploads or that increasing spend would fix the old worker.

45 distinct intake jobs existed: 26 metadata-not-review, 11 held, eight
queued for caption verification. Eight verification jobs: two verified,
two caption-timeout retries, three identity-evidence holds and one
conditional-verdict hold. Three latest completed intake windows used
18 attempts in total and queued only one source; the corresponding
verification windows verified one source. Counts are source jobs, not
independently judged review opportunities.

## Admin improvement

Critic channels has an authenticated, read-only coverage report. It
separates eligible distinct legacy/verified movie votes and recent votes,
pending and withheld movie rows, and verified exact TV scopes (including
verified neutral reviews) versus legacy TV rows. A filter shows channels
with no movie votes, only legacy votes, verified votes, or no recorded
scan yet. Missing scan data is unknown, never zero. It reads minimal
columns, paginates to avoid the response cap, refuses incomplete reports
and makes no paid provider requests. The snapshot is not transactional
across concurrent writes; refresh for the latest view.

No existing review, verdict, channel, schedule or budget changed.
Before raising the six/three attempt budgets, run the updated local
worker and compare the queue yield. Inspect real recent upload coverage
for the newly enrolled channels without using AI first.
