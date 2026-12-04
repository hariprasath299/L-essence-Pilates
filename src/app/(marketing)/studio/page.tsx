import type { Metadata } from 'next';
import Link from 'next/link';
import { ImageSlot } from '@/components/image-slot';
import { SiteNav } from '@/components/site-nav';

// Ported verbatim from prototype/studio.html.

export const metadata: Metadata = {
  title: "The studio — L'Essence Pilates",
  description:
    "One room, twelve reformers, High Street Northcote. The space, the equipment, and why it's small.",
  openGraph: {
    title: "The studio — L'Essence Pilates",
    description:
      'Twelve maple-framed reformers with towers, set far enough apart that nobody shares your air.',
  },
};

export default function StudioPage() {
  return (
    <div className="pg-studio">
      <SiteNav current="studio" />
      <div className="wrap">
        <header className="page-head">
          <span className="kicker">The studio</span>
          <h1>One room, done properly.</h1>
          <p className="sub">
            214 High Street, Northcote — a former print works with four-metre ceilings, north
            light, and exactly twelve reformers. Here is the space, the equipment, and why we kept
            it small.
          </p>
        </header>
        <figure className="hero-plate plate">
          <ImageSlot
            label="The studio floor"
            src="/photos/studio-wide.jpg"
            sizes="(max-width: 1240px) 100vw, 1200px"
            placeholder="Wide photograph — the full row of reformers under the north windows"
          />
        </figure>
        <hr className="rule" />
        <section className="split">
          <div>
            <h2>The space</h2>
            <p>
              One teaching room, 140 square metres, twelve stations with 1.8 metres between
              carriages — enough that a full class never feels like one. Concrete floor, cork
              underfoot at each station, and no mirrors on the working walls: you learn to feel a
              position before you check it. Two bathrooms, lockers, filtered water. No retail
              wall.
            </p>
          </div>
          <figure className="plate">
            <ImageSlot label="The room" src="/photos/studio-room.jpg" placeholder="Photograph — the room, empty, morning light" />
          </figure>
        </section>
        <section className="split rev">
          <figure className="plate">
            <ImageSlot
              label="A reformer in detail"
              src="/photos/studio-kit.jpg"
              placeholder="Photograph — carriage, springs and footbar, close"
            />
          </figure>
          <div>
            <h2>The machines</h2>
            <p>
              Twelve maple-framed reformers with full towers, bought new for the opening — the
              same apparatus used in comprehensive teacher training, not the lightweight studio
              version. Five springs per carriage, colour-coded by resistance; the instructor calls
              the setting and the class moves together. Serviced quarterly, straps replaced
              yearly, whether they need it or not.
            </p>
          </div>
        </section>
        <section className="split">
          <div>
            <h2>Why twelve</h2>
            <p>
              Reformer classes are taught, not hosted. At twelve, an instructor can see every
              carriage from anywhere in the room and correct yours by name before a habit sets in.
              At twenty, they can&rsquo;t — whatever the timetable says. Twelve is the largest
              class we can teach honestly, so twelve is the room.
            </p>
          </div>
          <figure className="plate">
            <ImageSlot
              label="Teaching in progress"
              src="/photos/studio-adjust.jpg"
              placeholder="Photograph — an instructor adjusting a client mid-exercise"
            />
          </figure>
        </section>
        <hr className="rule" />
        <section className="kit" aria-label="What's provided">
          <span className="kicker">On the shelf</span>
          <div className="grid">
            <div>
              <h3>Grip socks</h3>
              <p>Required; $4 at the desk or bring your own.</p>
            </div>
            <div>
              <h3>Boxes &amp; jumpboards</h3>
              <p>One per station, used in Reformer and Strength.</p>
            </div>
            <div>
              <h3>Props</h3>
              <p>Rings, light weights and balls, cleaned between classes.</p>
            </div>
            <div>
              <h3>Towels</h3>
              <p>Provided. You will rarely need one — see &ldquo;The hour&rdquo;.</p>
            </div>
          </div>
        </section>
        <hr className="rule" />
        <section className="cta">
          <p>See it with a class on the machines.</p>
          <Link className="btn btn-primary" href="/#intro">
            Book your intro — $45
          </Link>
        </section>
        <footer className="page-foot">
          © 2026 L&rsquo;Essence Pilates · 214 High Street, Northcote ·{' '}
          <Link href="/instructors">Instructors</Link> · <Link href="/faq">FAQ</Link> ·{' '}
          <Link href="/contact">Contact</Link> · <Link href="/legal">Terms &amp; privacy</Link>
        </footer>
      </div>
    </div>
  );
}
