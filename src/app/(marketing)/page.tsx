import type { Metadata } from 'next';
import Link from 'next/link';
import { ImageSlot } from '@/components/image-slot';
import { SiteNav } from '@/components/site-nav';
import { HomeFx } from './home-fx';

// Home — ported verbatim from prototype/index.html: hero video masthead
// (placeholder slot + scrim, transparent nav overlaid), stats, method,
// classes, intro-offer band, studio split, instructors, closing CTA (#intro),
// location/hours/contact grid.

export const metadata: Metadata = {
  title: "L'Essence Pilates — Reformer Pilates in Northcote",
  description:
    'Reformer Pilates in Northcote. 50-minute classes, 12 reformers, 3 instructors. Intro offer: 3 classes for $45.',
  openGraph: {
    title: "L'Essence Pilates — Reformer Pilates in Northcote",
    description:
      '50-minute reformer classes, never more than 12 people. Intro offer: 3 classes for $45, valid 14 days.',
    type: 'website',
  },
};

function Springs({ on, label }: { on: number; label: string }) {
  return (
    <div className="springs" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className={i < on ? 'spring on' : 'spring'} />
      ))}
      <span className="lbl">{label}</span>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="pg-home">
      <HomeFx />
      <header className="masthead">
        {/* Decorative loop: muted, no controls, paused by HomeFx under
            prefers-reduced-motion. */}
        <video src="/hero.mp4" poster="/hero-poster.jpg" autoPlay muted loop playsInline preload="auto" aria-hidden="true" />
        <div className="scrim" aria-hidden="true" />
        <SiteNav current="classes" overlay />
        <section className="hero wrap">
          <h1 className="display">
            <span className="line">Strength, quietly built.</span>
          </h1>
          <p className="sub">
            Reformer Pilates in Northcote. Fifty minutes on the machine, twelve reformers, never a
            class you can hide in.
          </p>
          <div className="row">
            <a className="btn btn-primary" href="#intro">
              Book an intro class
            </a>
          </div>
        </section>
      </header>
      <div className="wrap">
        <section className="stats" aria-label="The studio, by the numbers">
          <div className="grid">
            <div>
              <p className="stat-num gilt lead-one">12</p>
              <p className="stat-label">Reformers, one per person</p>
            </div>
            <div>
              <p className="stat-num">50</p>
              <p className="stat-label">Minutes, door to door</p>
            </div>
            <div>
              <p className="stat-num">3</p>
              <p className="stat-label">Instructors, all comprehensively certified</p>
            </div>
            <div>
              <p className="stat-num">34</p>
              <p className="stat-label">Classes on the weekly timetable</p>
            </div>
          </div>
        </section>

        <hr className="rule" />

        <section className="features" id="method">
          <span className="kicker">The method</span>
          <div className="cols">
            <div className="col">
              <h2>The machine</h2>
              <p>
                A reformer is a sprung carriage that glides on rails inside a timber frame, with a
                footbar at one end and straps at the other. You push, pull and hold against the
                springs&rsquo; resistance. It was designed by Joseph Pilates in 1914 and has barely
                needed changing since.
              </p>
            </div>
            <div className="col">
              <h2>The springs</h2>
              <p>
                Springs are colour-coded by resistance, and resistance is the whole point: more
                spring makes some exercises harder and others easier. Your instructor sets them for
                you until you know why. Nothing about it requires flexibility, experience or being
                good at gyms.
              </p>
            </div>
            <div className="col">
              <h2>The hour</h2>
              <p>
                Classes run 50 minutes, follow a set sequence, and work the whole body with
                particular attention to trunk and hip control. You will not jump, you will not
                sweat through your shirt, and you will feel muscles you could not previously name.
              </p>
            </div>
          </div>
        </section>

        <section className="features" id="classes">
          <span className="kicker">Classes</span>
          <div className="cols">
            <div className="col">
              <figure className="plate col-plate">
                <ImageSlot
                  label="Foundation class"
                  src="/photos/foundation.jpg"
                  placeholder="Photograph — a Foundation class, instructor at the footbar"
                />
              </figure>
              <Springs on={1} label="1 spring · light" />
              <h2>Foundation</h2>
              <p>
                Your first four to six weeks. The machine, the spring settings, the vocabulary, and
                how to move your spine and hips with control. Slower on purpose — everything you do
                later is built here.
              </p>
              <p className="meta">50 min · no experience assumed</p>
            </div>
            <div className="col">
              <figure className="plate col-plate">
                <ImageSlot
                  label="Reformer class"
                  src="/photos/reformer.jpg"
                  placeholder="Photograph — the room mid-sequence, carriages in motion"
                />
              </figure>
              <Springs on={2} label="2 springs · medium" />
              <h2>Reformer</h2>
              <p>
                The core of the timetable: a full-body class through the classical sequence —
                footwork, the hundred, long stretch, teaser — at working pace, with options up and
                down at every station.
              </p>
              <p className="meta">50 min · after Foundation</p>
            </div>
            <div className="col">
              <figure className="plate col-plate">
                <ImageSlot
                  label="Strength class"
                  src="/photos/strength.jpg"
                  placeholder="Photograph — loaded footwork on heavy springs"
                />
              </figure>
              <Springs on={3} label="3 springs · heavy" />
              <h2>Strength</h2>
              <p>
                Heavier springs, slower tempo, fewer exercises done harder. Loaded footwork,
                jumpboard intervals and long holds. For regulars who want the machine to push back.
              </p>
              <p className="meta">50 min · 12 classes&rsquo; experience</p>
            </div>
          </div>
        </section>

        <hr className="rule" />

        <section className="offer-band" aria-label="Intro offer">
          <p>New here? Three classes, $45, valid 14 days.</p>
          <a className="btn btn-primary" href="#intro">
            Book your intro
          </a>
        </section>

        <hr className="rule" />

        <section className="split" id="studio">
          <div className="split-copy">
            <span className="kicker">The studio</span>
            <h2 className="split-title">Twelve reformers. On purpose.</h2>
            <p className="note">
              One room on High Street, Northcote: twelve maple-framed reformers with towers, set
              far enough apart that nobody shares your air. Small is not a compromise — at twelve,
              an instructor can see every carriage in the room and correct yours by name. Boxes,
              jumpboards and grip socks live on the shelf; bring nothing but shoes you can take
              off.
            </p>
          </div>
          <figure className="split-figure plate">
            <ImageSlot
              label="Studio photograph"
              src="/photos/studio-tall.jpg"
              placeholder="Studio photograph — the row of reformers in morning light"
            />
          </figure>
        </section>

        <section className="features" id="instructors">
          <span className="kicker">Instructors</span>
          <div className="cols">
            <div className="col">
              <figure className="plate col-plate portrait">
                <ImageSlot label="Claire Duval" src="/photos/claire.jpg" placeholder="Portrait — Claire Duval" />
              </figure>
              <h2>Claire Duval</h2>
              <p>
                Founder. Comprehensively certified (Polestar, 2014); 600-hour apparatus training.
                Ten years teaching in Melbourne studios before opening her own. Teaches most
                mornings and takes every Foundation intake herself.
              </p>
            </div>
            <div className="col">
              <figure className="plate col-plate portrait">
                <ImageSlot label="Mia Okafor" src="/photos/mia.jpg" placeholder="Portrait — Mia Okafor" />
              </figure>
              <h2>Mia Okafor</h2>
              <p>
                Comprehensively certified (BASI, 2019), with a clinical background in exercise
                physiology. Runs the Strength classes and the prenatal adaptations. Will notice the
                shoulder you didn&rsquo;t mention.
              </p>
            </div>
            <div className="col">
              <figure className="plate col-plate portrait">
                <ImageSlot label="Tom Reyes" src="/photos/tom.jpg" placeholder="Portrait — Tom Reyes" />
              </figure>
              <h2>Tom Reyes</h2>
              <p>
                Comprehensively certified (Polestar, 2021). Came to Pilates from distance running
                and an uncooperative back, which is exactly the story half the room walks in with.
                Evenings and weekends.
              </p>
            </div>
          </div>
        </section>

        <hr className="rule" />

        <section className="close" id="intro">
          <span className="kicker">The intro offer</span>
          <h3>Three classes. Forty-five dollars. Fourteen days.</h3>
          <p className="sub">
            Enough to learn the machine and decide honestly whether this is your studio. New
            clients only; credits start at your first class, not at purchase. That is the whole
            deal — no auto-renew, nothing to cancel.
          </p>
          <div className="row">
            <Link className="btn btn-primary" href="/timetable">
              Book your intro — $45
            </Link>
          </div>
        </section>

        <hr className="rule" />

        <section className="foot-grid" aria-label="Location, hours and contact">
          <div>
            <span className="kicker">Find us</span>
            <p>
              214 High Street
              <br />
              Northcote VIC 3070
              <br />
              Two minutes from the 86 tram; two-hour parking on Mitchell Street.
            </p>
          </div>
          <div>
            <span className="kicker">Hours</span>
            <p>
              Mon–Fri · 6:00–19:30
              <br />
              Sat–Sun · 7:00–12:00
              <br />
              First class of the day is 6:00 sharp.
            </p>
          </div>
          <div>
            <span className="kicker">Contact</span>
            <p>
              <a href="mailto:hello@lessence.com.au">hello@lessence.com.au</a>
              <br />
              <a href="tel:+61390001214">(03) 9000 1214</a>
              <br />
              @lessence.pilates
            </p>
          </div>
        </section>

        <footer>
          © 2026 L&rsquo;Essence Pilates · ABN 12 345 678 910 ·{' '}
          <Link href="/studio">Studio</Link> · <Link href="/instructors">Instructors</Link> ·{' '}
          <Link href="/faq">FAQ</Link> · <Link href="/contact">Contact</Link> ·{' '}
          <Link href="/legal">Terms &amp; privacy</Link>
        </footer>
      </div>
    </div>
  );
}
