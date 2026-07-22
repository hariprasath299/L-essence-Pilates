import '../prisma/load-env';
import { randomInt } from 'node:crypto';
import { db } from '../src/server/lib/db';
import { hash } from '../src/server/lib/password';

// `pnpm tsx scripts/create-owner.ts <email> [name]` — create (or promote) a
// real owner account and set a fresh password, printed once.
//
// Why this exists: the seed owner is `owner@lessence.test`, a domain that can
// never receive mail, and its password was rotated to an unrecorded random by
// scripts/rotate-dev-users.ts when this database started serving production.
// That account cannot be recovered and should not outlive the dev phase. The
// person running the studio needs an owner login on an address they can
// actually receive a password reset at.
//
// The password is printed to the terminal exactly once and stored only as an
// argon2id hash. It is not recoverable afterwards — put it in a password
// manager before closing the window. Existing sessions are revoked, so anyone
// already signed in as this user is signed out.

// no 0/O/1/l/I — these get read off a screen and typed on a phone
const ALPHABET = 'abcdefghijkmnpqrstuvwxyzACDEFGHJKLMNPQRSTUVWXYZ23456789';

function generatePassword(): string {
  const group = () =>
    Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return [group(), group(), group(), group()].join('-'); // ~114 bits
}

async function main(): Promise<void> {
  const email = process.argv[2]?.trim().toLowerCase();
  const name = process.argv[3]?.trim() || 'Owner';
  if (!email || !email.includes('@')) {
    console.error('usage: pnpm tsx scripts/create-owner.ts <email> [name]');
    process.exit(1);
  }

  // never the full URL — just enough to prove which database this is
  const host = process.env.DATABASE_URL?.match(/@([^/:?]+)/)?.[1] ?? 'unknown';
  console.log(`database: ${host}\n`);

  const password = generatePassword();
  const passwordHash = await hash(password);

  const existing = await db.user.findUnique({ where: { email } });
  const user = existing
    ? await db.user.update({
        where: { email },
        data: { passwordHash, role: 'owner', name: process.argv[3]?.trim() || existing.name },
      })
    : await db.user.create({ data: { email, name, passwordHash, role: 'owner' } });

  const revoked = await db.authSession.deleteMany({ where: { userId: user.id } });

  console.log(existing ? 'promoted existing user to owner' : 'created new owner');
  console.log(`  email:    ${user.email}`);
  console.log(`  password: ${password}`);
  console.log(`  role:     ${user.role}`);
  console.log(`  sessions revoked: ${revoked.count}`);
  console.log('\nSave the password now — it is stored only as a hash and cannot be shown again.');
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
