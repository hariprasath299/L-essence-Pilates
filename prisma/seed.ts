import './load-env';
import { pathToFileURL } from 'node:url';
import { db } from '../src/server/lib/db';
import { PlanCode, Role } from '../src/generated/prisma/enums';
import { hash } from '../src/server/lib/password';
import { generateSessions } from '../src/server/services/timetable';

// Deterministic, idempotent seed (upserts + skipDuplicates): class types,
// instructors, plans, and the opening timetable. No credits are granted here —
// credits move only through the ledger service (CLAUDE.md), which does not
// exist until Phase 5.

const CLASS_TYPES = ['Reformer', 'Foundation', 'Strength'] as const;

const INSTRUCTORS = ['Claire Duval', 'Mia Okafor', 'Tom Reyes'] as const;

const PLANS: {
  code: PlanCode;
  name: string;
  weeklyPriceCents: number;
  weeklyCredits: number | null;
  founding: boolean;
}[] = [
  { code: PlanCode.one, name: 'One a week', weeklyPriceCents: 3200, weeklyCredits: 1, founding: false },
  { code: PlanCode.two, name: 'Two a week', weeklyPriceCents: 5600, weeklyCredits: 2, founding: false },
  {
    code: PlanCode.unlimited,
    name: 'Unlimited',
    weeklyPriceCents: 8900,
    weeklyCredits: null,
    founding: false,
  },
  {
    code: PlanCode.founding_two,
    name: 'Founding membership',
    weeklyPriceCents: 4200,
    weeklyCredits: 2,
    founding: true,
  },
];

// Opening day Mon 5 Oct 2026, 12 weeks out; regeneration/extension jobs come later.
export const SEED_FROM_DAY = '2026-10-05';
export const SEED_DAYS = 12 * 7;

// Dev sign-ins (Phase 3): one user per role for local testing, instructors
// linked to their Instructor rows. Never created in production — real
// accounts arrive there through signup and get roles promoted by hand
// (deviation log). Passwords hash through the same argon2id path as signup.
export const DEV_PASSWORD = 'dev-password';
export const DEV_USERS: { name: string; email: string; role: Role; instructorName?: string }[] = [
  { name: 'Dev Owner', email: 'owner@lessence.test', role: Role.owner },
  { name: 'Dev Staff', email: 'staff@lessence.test', role: Role.staff },
  {
    name: 'Claire Duval',
    email: 'claire@lessence.test',
    role: Role.instructor,
    instructorName: 'Claire Duval',
  },
  {
    name: 'Mia Okafor',
    email: 'mia@lessence.test',
    role: Role.instructor,
    instructorName: 'Mia Okafor',
  },
  {
    name: 'Tom Reyes',
    email: 'tom@lessence.test',
    role: Role.instructor,
    instructorName: 'Tom Reyes',
  },
  { name: 'Dev Member', email: 'member@lessence.test', role: Role.member },
];

async function seedDevUsers() {
  for (const { name, email, role, instructorName } of DEV_USERS) {
    // create-if-missing rather than upsert: an existing user keeps their
    // password hash (and any password they changed it to)
    let user = await db.user.findUnique({ where: { email } });
    if (!user) {
      user = await db.user.create({
        data: { name, email, role, passwordHash: await hash(DEV_PASSWORD) },
      });
    }
    if (instructorName) {
      await db.instructor.update({ where: { name: instructorName }, data: { userId: user.id } });
    }
  }
}

export async function seed() {
  for (const name of CLASS_TYPES) {
    await db.classType.upsert({ where: { name }, update: {}, create: { name } });
  }

  for (const name of INSTRUCTORS) {
    await db.instructor.upsert({ where: { name }, update: {}, create: { name } });
  }

  for (const plan of PLANS) {
    const { code, ...fields } = plan;
    // update corrects drift in canonical values but never touches
    // stripePriceId — scripts/stripe-setup.ts (Phase 4) owns that column.
    await db.plan.upsert({ where: { code }, update: fields, create: plan });
  }

  const classTypeId = Object.fromEntries(
    (await db.classType.findMany()).map((t) => [t.name, t.id]),
  );
  const instructorId = Object.fromEntries(
    (await db.instructor.findMany()).map((i) => [i.name, i.id]),
  );

  const sessions = generateSessions(SEED_FROM_DAY, SEED_DAYS);
  await db.classSession.createMany({
    data: sessions.map((s) => ({
      classTypeId: classTypeId[s.classType],
      instructorId: instructorId[s.instructor],
      startsAt: s.startsAt,
      durationMin: s.durationMin,
      capacity: s.capacity,
    })),
    skipDuplicates: true, // @@unique([instructorId, startsAt]) makes reruns no-ops
  });

  if (process.env.NODE_ENV !== 'production') {
    await seedDevUsers();
  }

  return {
    classTypes: await db.classType.count(),
    instructors: await db.instructor.count(),
    plans: await db.plan.count(),
    sessions: await db.classSession.count(),
  };
}

async function main() {
  const counts = await seed();
  console.log(
    `Seeded: ${counts.classTypes} class types, ${counts.instructors} instructors, ` +
      `${counts.plans} plans, ${counts.sessions} sessions.`,
  );
  if (process.env.NODE_ENV !== 'production') {
    console.log(
      `Dev sign-ins (password "${DEV_PASSWORD}" for all): ` +
        DEV_USERS.map((u) => u.email).join(', '),
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
