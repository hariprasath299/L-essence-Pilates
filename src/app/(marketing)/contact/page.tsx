import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteNav } from '@/components/site-nav';

// Ported verbatim from prototype/contact.html.

export const metadata: Metadata = {
  title: "Contact — L'Essence Pilates",
  description: '214 High Street, Northcote. Hours, parking, transport, phone and email.',
  openGraph: {
    title: "Contact — L'Essence Pilates",
    description: 'Two minutes from the 86 tram. First class 6:00 sharp.',
  },
};

export default function ContactPage() {
  return (
    <div className="pg-contact">
      <SiteNav current="contact" />
      <div className="wrap">
        <header className="page-head">
          <span className="kicker">Contact</span>
          <h1>Finding the door</h1>
          <p className="sub">
            214 High Street, Northcote VIC 3070 — between the bakery and the framer, black door,
            brass plate. If you can smell bread, you&rsquo;re within twenty metres.
          </p>
        </header>
        <hr className="rule" />
        <section className="contact">
          <figure className="plate">
            {/* OpenStreetMap embed, marker on the High Street / Mitchell Street corner. */}
            <div className="image-slot photo map">
              <iframe
                title="Map of the studio location"
                src="https://www.openstreetmap.org/export/embed.html?bbox=144.9947%2C-37.7748%2C145.0027%2C-37.7699&layer=mapnik&marker=-37.77235%2C144.99868"
                referrerPolicy="no-referrer"
              />
            </div>
          </figure>
          <div>
            <div className="block">
              <h2>Getting here</h2>
              <p>
                Tram 86 to stop 31 (Mitchell Street) — two minutes&rsquo; walk. By train, Croxton
                Station is eight minutes on foot. Driving: two-hour free parking on Mitchell
                Street, all-day paid parking behind the library. Bike hoops at the door.
              </p>
            </div>
            <div className="block">
              <h2>Hours</h2>
              <table className="hours-table">
                <tbody>
                  <tr>
                    <td>Mon–Fri</td>
                    <td>6:00 – 19:30</td>
                  </tr>
                  <tr>
                    <td>Sat–Sun</td>
                    <td>7:00 – 12:00</td>
                  </tr>
                </tbody>
              </table>
              <p>
                The first class of the day starts at 6:00 sharp and the door opens at 5:45. The
                desk is staffed whenever classes run.
              </p>
            </div>
            <div className="block">
              <h2>Reach us</h2>
              <p>
                <a href="tel:+61390001214">(03) 9000 1214</a> — answered during desk hours.
                <br />
                <a href="mailto:hello@lessence.com.au">hello@lessence.com.au</a> — a person
                replies, usually same day.
                <br />
                @lessence.pilates on Instagram.
              </p>
            </div>
            <div className="block">
              <h2>Post</h2>
              <p>
                L&rsquo;Essence Pilates Pty Ltd, 214 High Street, Northcote VIC 3070. ABN 12 345
                678 910.
              </p>
            </div>
          </div>
        </section>
        <footer className="page-foot">
          © 2026 L&rsquo;Essence Pilates · <Link href="/instructors">Instructors</Link> ·{' '}
          <Link href="/faq">FAQ</Link> · <Link href="/legal">Terms &amp; privacy</Link>
        </footer>
      </div>
    </div>
  );
}
