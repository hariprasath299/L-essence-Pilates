'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

// "Sign out" per the prototype's account screen (ghost button).
export function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.refresh(); // server page re-renders in the signed-out state
    }
  }

  return (
    <button type="button" className="btn btn-ghost btn-block" disabled={pending} onClick={signOut}>
      Sign out
    </button>
  );
}
