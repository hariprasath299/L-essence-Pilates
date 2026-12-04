'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';

// The strip across the top of every signed-in screen: brand (back to the
// site), the screens this role may open, sign out. No prototype source — the
// prototype's app views were separate files with no way between them.
export function AppBar({ links }: { links: { href: string; label: string }[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.push('/');
      router.refresh();
    }
  }

  return (
    <nav className={links.length > 2 ? 'app-bar app-bar-wide' : 'app-bar'} aria-label="Account">
      <Link className="app-brand" href="/">
        L&rsquo;Essence Pilates
      </Link>
      <div className="app-links">
        {links.map(({ href, label }) => (
          <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </div>
      <button type="button" className="app-signout" disabled={pending} onClick={signOut}>
        Sign out
      </button>
    </nav>
  );
}
