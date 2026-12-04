'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { roleHome } from '@/lib/role-home';

// Marketing nav per MASTER-PROMPT §3: brand · Classes · Timetable · Pricing ·
// Membership · Studio · FAQ · Contact · Sign in (secondary) · Book
// (primary). `overlay` is the home hero's transparent variant (no hairline).
//
// Two things the spec's static nav could not do, both added 2026-12-05 (see
// PROJECT-STATE deviation log): below 1000px the links fold behind a Menu
// button instead of vanishing, and a signed-in visitor sees "My account"
// (their role's home screen) where "Sign in" was. The pages stay static — the
// nav asks /api/auth/me after load.

const LINKS = [
  { href: '/#classes', label: 'Classes', key: 'classes' },
  { href: '/timetable', label: 'Timetable', key: 'timetable' },
  { href: '/pricing', label: 'Pricing', key: 'pricing' },
  { href: '/membership', label: 'Membership', key: 'membership' },
  { href: '/studio', label: 'Studio', key: 'studio' },
  { href: '/faq', label: 'FAQ', key: 'faq' },
  { href: '/contact', label: 'Contact', key: 'contact' },
] as const;

export type NavKey = (typeof LINKS)[number]['key'];

export function SiteNav({ current, overlay = false }: { current?: NavKey; overlay?: boolean }) {
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data: { user: { role: string } | null }) => {
        if (data.user) setAccount(roleHome(data.user.role));
      })
      .catch(() => {}); // signed-out is the safe default
  }, []);

  return (
    <nav className={overlay ? 'nav nav-over' : 'nav'} data-open={open || undefined}>
      <Link className="nav-brand" href="/" style={{ textDecoration: 'none' }}>
        L&rsquo;Essence Pilates
      </Link>
      <div className="nav-links" id="nav-links" onClick={() => setOpen(false)}>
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
        <Link className="btn btn-secondary" href={account ?? '/login'}>
          {account ? 'My account' : 'Sign in'}
        </Link>
      </div>
      <button
        type="button"
        className="btn btn-secondary nav-toggle"
        aria-expanded={open}
        aria-controls="nav-links"
        onClick={() => setOpen(!open)}
      >
        {open ? 'Close' : 'Menu'}
      </button>
      <Link className="btn btn-primary" href="/#intro">
        Book
      </Link>
    </nav>
  );
}
