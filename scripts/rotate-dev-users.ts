import '../prisma/load-env';
import { randomBytes } from 'node:crypto';
import { db } from '../src/server/lib/db';
import { hash } from '../src/server/lib/password';

// `pnpm tsx scripts/rotate-dev-users.ts` — neutralises the dev seed logins.
// The Neon DB serving production holds the `@lessence.test` users created by
// local seeding, all with the publicly known password 'dev-password'. Rotate
// each to an unrecorded random password and revoke their sessions; Instructor
// links stay intact. Re-run after any re-seed against a production database.

async function main(): Promise<void> {
  const devUsers = await db.user.findMany({
    where: { email: { endsWith: '@lessence.test' } },
    select: { id: true, email: true, role: true },
  });
  for (const user of devUsers) {
    const newPassword = randomBytes(32).toString('hex'); // never logged
    await db.user.update({
      where: { id: user.id },
      data: { passwordHash: await hash(newPassword) },
    });
    const revoked = await db.authSession.deleteMany({ where: { userId: user.id } });
    console.log(`rotated ${user.email} (${user.role}); sessions revoked: ${revoked.count}`);
  }
  console.log(`done: ${devUsers.length} dev users neutralised`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
