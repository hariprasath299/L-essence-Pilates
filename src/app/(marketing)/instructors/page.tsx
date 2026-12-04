import type { Metadata } from 'next';
import Link from 'next/link';
import { ImageSlot } from '@/components/image-slot';
import { SiteNav } from '@/components/site-nav';

// Ported verbatim from prototype/instructors.html. The prototype nav has no
// Instructors link, so no aria-current on this page.

export const metadata: Metadata = {
  title: "Instructors — L'Essence Pilates",
  description: 'Three instructors, all comprehensively certified. Who they are and when they teach.',
  openGraph: {
    title: "Instructors — L'Essence Pilates",
    description:
      'Claire Duval, Mia Okafor and Tom Reyes — comprehensively certified, between them at every hour on the timetable.',
  },
};

export default function InstructorsPage() {
  return (
    <div className="pg-instructors">
      <SiteNav />
      <div className="wrap">
        <header className="page-head">
          <span className="kicker">Instructors</span>
          <h1>Three of us. That&rsquo;s deliberate.</h1>
          <p className="sub">
            Every class is taught by one of three people, all comprehensively certified — the
            450-plus-hour apparatus qualification, not the weekend mat course. Small teaching
            team, consistent teaching.
          </p>
        </header>
        <hr className="rule" />
        <article className="profile" id="claire">
          <figure className="plate">
            <ImageSlot
              label="Claire Duval"
              src="/photos/claire.jpg"
              placeholder="Portrait — Claire, at the footbar, not looking at camera"
            />
          </figure>
          <div>
            <h2>Claire Duval</h2>
            <p className="cred">Founder · Polestar comprehensive, 2014 · 600 apparatus hours</p>
            <p className="bio">
              Claire taught for ten years across three Melbourne studios before opening her own,
              and the studio is a list of everything she promised herself she&rsquo;d do
              differently: twelve machines, no mirrors, no music you have to shout over. She takes
              every Foundation intake personally, because the first six weeks decide whether
              Pilates becomes something you do or something you did.
            </p>
            <p className="bio">Ask her about spring settings. Budget ten minutes.</p>
            <p className="teaches">
              Teaches: weekday mornings, 6:00–12:15 · <Link href="/timetable">See her classes</Link>
            </p>
          </div>
        </article>
        <article className="profile" id="mia">
          <figure className="plate">
            <ImageSlot
              label="Mia Okafor"
              src="/photos/mia.jpg"
              placeholder="Portrait — Mia, mid-demonstration on the carriage"
            />
          </figure>
          <div>
            <h2>Mia Okafor</h2>
            <p className="cred">BASI comprehensive, 2019 · BSc Exercise Physiology</p>
            <p className="bio">
              Mia came from clinical exercise physiology, where &ldquo;it hurts when I do
              this&rdquo; is the start of the conversation, not the end of it. She runs the
              Strength programme and all prenatal adaptations, and keeps a written note on every
              injury flag in the room. She will notice the shoulder you didn&rsquo;t mention,
              usually within one class.
            </p>
            <p className="teaches">
              Teaches: weekday middays and Strength evenings ·{' '}
              <Link href="/timetable">See her classes</Link>
            </p>
          </div>
        </article>
        <article className="profile" id="tom">
          <figure className="plate">
            <ImageSlot
              label="Tom Reyes"
              src="/photos/tom.jpg"
              placeholder="Portrait — Tom, setting springs between classes"
            />
          </figure>
          <div>
            <h2>Tom Reyes</h2>
            <p className="cred">Polestar comprehensive, 2021</p>
            <p className="bio">
              Tom was a distance runner with an uncooperative back, which is the story half the
              room walks in with. Two years of reformer work fixed what three physios had managed
              to rent. He retrained, then kept the runner&rsquo;s habit of counting everything —
              expect precise reps, precise tempo, and a dry joke at exactly the moment you need
              one.
            </p>
            <p className="teaches">
              Teaches: weekday evenings and weekends · <Link href="/timetable">See his classes</Link>
            </p>
          </div>
        </article>
        <footer className="page-foot">
          © 2026 L&rsquo;Essence Pilates · 214 High Street, Northcote ·{' '}
          <Link href="/studio">Studio</Link> · <Link href="/faq">FAQ</Link> ·{' '}
          <Link href="/contact">Contact</Link> · <Link href="/legal">Terms &amp; privacy</Link>
        </footer>
      </div>
    </div>
  );
}
