import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { PollCard } from '@/components/polls/poll-card';

export async function HomePoll() {
  const { data } = await supabase.from('polls')
    .select('id, question, is_active, closes_at, poll_options(id, label, position), poll_votes(option_id)')
    .eq('is_active', true)
    .or('closes_at.is.null,closes_at.gt.' + new Date().toISOString())
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  return (
    <section className="rm-poll" data-keep-dark>
      <h2>Your <span>verdict</span></h2>
      {data && data.poll_options.length > 1
        ? <PollCard poll={data} compact />
        : <p className="rm-no-poll">No poll open right now.</p>}
      <Link href="/polls" className="rm-poll-link">All community polls →</Link>
    </section>
  );
}
