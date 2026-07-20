import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { roleAllows } from '@/server/lib/roles';
import { getCurrentUser } from '@/server/lib/session';
import { ownerMetrics } from '@/server/services/staff';
import '../staff.css';

// Owner dashboard (prototype/owner.html, MASTER-PROMPT §3.17): the five
// numbers the phase file names. Before opening day nothing has run, so the
// rate figures report "—" rather than a confident 0%.

export const metadata: Metadata = { title: "Owner — L'Essence Pilates" };

export const dynamic = 'force-dynamic';

const money = (cents: number) =>
  `$${Math.round(cents / 100).toLocaleString('en-AU')}`;

export default async function OwnerPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent('/owner')}`);
  if (!roleAllows(user.role, 'owner')) {
    return (
      <div className="pg-gate">
        <h1>No access</h1>
        <p>You don&rsquo;t have access to that. If that looks wrong, ask Claire.</p>
      </div>
    );
  }

  const m = await ownerMetrics();

  return (
    <div className="pg-owner app-view">
      <div className="wrap">
        <header className="head">
          <div>
            <span className="kicker">Owner</span>
            <h1>The numbers, weekly</h1>
          </div>
          <span className="period">{m.weekLabel}</span>
        </header>
        <hr className="rule" />
        <section className="nums" aria-label="Key numbers">
          <div className="num">
            <h2>{money(m.mrrCents)}</h2>
            <p className="lbl">MRR (weekly)</p>
          </div>
          <div className="num">
            <h2>{m.fillRate === null ? '—' : `${Math.round(m.fillRate * 100)}%`}</h2>
            <p className="lbl">Class fill rate</p>
          </div>
          <div className="num">
            <h2>{m.classesRun === 0 ? '—' : m.noShows}</h2>
            <p className="lbl">No-shows this week</p>
          </div>
          <div className="num liab">
            <h2>{m.outstandingCredits}</h2>
            <p className="lbl">Outstanding credit liability</p>
            <p className="note">
              Unspent credits — classes you owe and have already banked cash for.
            </p>
          </div>
          <div className="num">
            <h2>{m.foundingMembers}</h2>
            <p className="lbl">Founding members</p>
          </div>
        </section>
        <hr className="rule" />
        <p className="period" style={{ display: 'block', padding: 'var(--leading) 0' }}>
          {m.classesRun === 0
            ? `No classes have run this week, so fill rate and no-shows have nothing to report yet. ${m.activeMembers} active ${m.activeMembers === 1 ? 'membership' : 'memberships'} standing behind the MRR figure.`
            : `${m.classesRun} ${m.classesRun === 1 ? 'class' : 'classes'} run this week · ${m.activeMembers} active ${m.activeMembers === 1 ? 'membership' : 'memberships'}.`}
        </p>
      </div>
    </div>
  );
}
