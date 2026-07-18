import Link from 'next/link';

// Marketing nav per MASTER-PROMPT §3: brand · Classes · Timetable · Pricing ·
// Membership · Studio · FAQ · Contact · Presale · Sign in (secondary) · Book
// (primary). `overlay` is the home hero's transparent variant (no hairline).
// Sign in points at /login until the portal exists (Phase 7).

const LINKS = [
  { href: '/#classes', label: 'Classes', key: 'classes' },
  { href: '/timetable', label: 'Timetable', key: 'timetable' },
  { href: '/pricing', label: 'Pricing', key: 'pricing' },
  { href: '/membership', label: 'Membership', key: 'membership' },
  { href: '/studio', label: 'Studio', key: 'studio' },
  { href: '/faq', label: 'FAQ', key: 'faq' },
  { href: '/contact', label: 'Contact', key: 'contact' },
  { href: '/presale', label: 'Presale', key: 'presale' },
] as const;

export type NavKey = (typeof LINKS)[number]['key'];

export function SiteNav({ current, overlay = false }: { current?: NavKey; overlay?: boolean }) {
  return (
    <nav className={overlay ? 'nav nav-over' : 'nav'}>
      <Link className="nav-brand" href="/" style={{ textDecoration: 'none' }}>
        L&rsquo;Essence Pilates
      </Link>
      {LINKS.map(({ href, label, key }) => (
        <Link
          key={key}
          href={href}
          aria-current={
            key === current ? (key === 'classes' ? 'location' : 'page') : undefined
          }
        >
          {label}
        </Link>
      ))}
      <Link className="btn btn-secondary" href="/login">
        Sign in
      </Link>
      <Link className="btn btn-primary" href="/#intro">
        Book
      </Link>
    </nav>
  );
}
