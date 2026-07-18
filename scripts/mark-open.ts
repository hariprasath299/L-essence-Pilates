import '../prisma/load-env';
import { db } from '../src/server/lib/db';
import { STUDIO_OPENED_KEY } from '../src/server/services/presale';

// `pnpm tsx scripts/mark-open.ts` — records that the studio actually opened,
// which stands the 1 November refund guard down. Owner UI replaces this later.

async function main(): Promise<void> {
  const value = new Date().toISOString();
  await db.appSetting.upsert({
    where: { key: STUDIO_OPENED_KEY },
    create: { key: STUDIO_OPENED_KEY, value },
    update: {}, // already marked open — first timestamp stands
  });
  const row = await db.appSetting.findUniqueOrThrow({ where: { key: STUDIO_OPENED_KEY } });
  console.log(`${STUDIO_OPENED_KEY} = ${row.value}`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
