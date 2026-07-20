import { existsSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Phase 7 staff views. Two things here are worth a test rather than a
// click-through: the health-note reveal, which is the app's only read path to
// sensitive data and must refuse everyone except the instructor actually
// taking the class; and the owner metrics, whose credit-liability figure is
// money-adjacent. Metrics are asserted as *deltas* against a baseline, since
// the suite shares one Neon database with the seed and the other suites.

const envFile = ['.env.local', '.env'].find((file) => existsSync(file));
if (envFile) {
  process.loadEnvFile(envFile);
}
process.env.TOKEN_PEPPER ??= 'vitest-pepper';
process.env.RESEND_API_KEY = '';

const hasDb = Boolean(process.env.DATABASE_URL);

const EMAIL_SUFFIX = '@phase7-staff.lessence.test';
const uniqueEmail = (tag: string) =>
  `${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}${EMAIL_SUFFIX}`;

const FIXTURE_CLASS = 'P7 Staff Fixture';
const FIXTURE_INSTRUCTOR_A = 'P7 Staff Instructor A';
const FIXTURE_INSTRUCTOR_B = 'P7 Staff Instructor B';

describe.skipIf(!hasDb)('staff views (integration — requires DATABASE_URL)', () => {
  let classTypeId: string;
  let instructorAId: string;
  let instructorBId: string;
  let teacherAUserId: string;
  let teacherBUserId: string;

  const cleanup = async () => {
    const { db } = await import('../src/server/lib/db');
    const users = await db.user.findMany({
      where: { email: { endsWith: EMAIL_SUFFIX } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    await db.healthNoteAccess.deleteMany({
      where: { OR: [{ subjectUserId: { in: ids } }, { accessorUserId: { in: ids } }] },
    });
    await db.healthNote.deleteMany({ where: { userId: { in: ids } } });
    await db.creditLedger.deleteMany({ where: { userId: { in: ids } } });
    await db.waitlistEntry.deleteMany({ where: { userId: { in: ids } } });
    await db.booking.deleteMany({ where: { userId: { in: ids } } });
    await db.creditGrant.deleteMany({ where: { userId: { in: ids } } });
    await db.membership.deleteMany({ where: { userId: { in: ids } } });
    const classType = await db.classType.findUnique({ where: { name: FIXTURE_CLASS } });
    if (classType) {
      await db.classSession.deleteMany({ where: { classTypeId: classType.id } });
    }
    await db.instructor.deleteMany({
      where: { name: { in: [FIXTURE_INSTRUCTOR_A, FIXTURE_INSTRUCTOR_B] } },
    });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    if (classType) {
      await db.classType.delete({ where: { id: classType.id } });
    }
  };

  beforeAll(async () => {
    await cleanup();
    const { db } = await import('../src/server/lib/db');
    classTypeId = (await db.classType.create({ data: { name: FIXTURE_CLASS } })).id;

    const teacherA = await db.user.create({
      data: {
        name: 'Teacher A',
        email: uniqueEmail('teacher-a'),
        passwordHash: 'x',
        role: 'instructor',
      },
    });
    const teacherB = await db.user.create({
      data: {
        name: 'Teacher B',
        email: uniqueEmail('teacher-b'),
        passwordHash: 'x',
        role: 'instructor',
      },
    });
    teacherAUserId = teacherA.id;
    teacherBUserId = teacherB.id;
    instructorAId = (
      await db.instructor.create({ data: { name: FIXTURE_INSTRUCTOR_A, userId: teacherA.id } })
    ).id;
    instructorBId = (
      await db.instructor.create({ data: { name: FIXTURE_INSTRUCTOR_B, userId: teacherB.id } })
    ).id;
  }, 120_000);

  afterAll(async () => {
    await cleanup();
  }, 120_000);

  const makeSession = async (instructorId: string, startsAt: Date, capacity = 12) => {
    const { db } = await import('../src/server/lib/db');
    return db.classSession.create({
      data: { classTypeId, instructorId, startsAt, capacity },
    });
  };

  const makeMember = async (tag: string) => {
    const { db } = await import('../src/server/lib/db');
    return db.user.create({
      data: { name: `Member ${tag}`, email: uniqueEmail(tag), passwordHash: 'x' },
    });
  };

  describe('health-note reveal', () => {
    it('gives the text to the instructor taking the class and audits the read', async () => {
      const { db } = await import('../src/server/lib/db');
      const { revealHealthNote, saveHealthNote } = await import(
        '../src/server/services/health-notes'
      );

      const member = await makeMember('reveal-ok');
      await saveHealthNote(member.id, 'Left shoulder — no overhead load', true);
      const session = await makeSession(instructorAId, new Date(Date.now() + 86_400_000));
      await db.booking.create({
        data: { userId: member.id, sessionId: session.id, status: 'booked' },
      });

      const result = await revealHealthNote(teacherAUserId, member.id, session.id);
      expect(result.text).toBe('Left shoulder — no overhead load');

      const audit = await db.healthNoteAccess.findMany({
        where: { subjectUserId: member.id, accessorUserId: teacherAUserId, sessionId: session.id },
      });
      expect(audit).toHaveLength(1);
    });

    it('refuses an instructor who is not taking that class, and writes no audit row', async () => {
      const { db } = await import('../src/server/lib/db');
      const { revealHealthNote, saveHealthNote } = await import(
        '../src/server/services/health-notes'
      );

      const member = await makeMember('reveal-wrong-teacher');
      await saveHealthNote(member.id, 'Prenatal 24 wks', true);
      const session = await makeSession(instructorAId, new Date(Date.now() + 2 * 86_400_000));
      await db.booking.create({
        data: { userId: member.id, sessionId: session.id, status: 'booked' },
      });

      await expect(revealHealthNote(teacherBUserId, member.id, session.id)).rejects.toMatchObject({
        status: 403,
      });
      const audit = await db.healthNoteAccess.findMany({
        where: { subjectUserId: member.id, accessorUserId: teacherBUserId },
      });
      expect(audit).toHaveLength(0);
    });

    it('refuses a member who is not on that roster, including a cancelled booking', async () => {
      const { db } = await import('../src/server/lib/db');
      const { revealHealthNote, saveHealthNote } = await import(
        '../src/server/services/health-notes'
      );

      const stranger = await makeMember('reveal-stranger');
      await saveHealthNote(stranger.id, 'Right knee', true);
      const session = await makeSession(instructorAId, new Date(Date.now() + 3 * 86_400_000));

      // never booked
      await expect(
        revealHealthNote(teacherAUserId, stranger.id, session.id),
      ).rejects.toMatchObject({ status: 404 });

      // booked, then cancelled — off the roster again
      await db.booking.create({
        data: { userId: stranger.id, sessionId: session.id, status: 'cancelled' },
      });
      await expect(
        revealHealthNote(teacherAUserId, stranger.id, session.id),
      ).rejects.toMatchObject({ status: 404 });
    });

    it('stops revealing once consent is withdrawn', async () => {
      const { db } = await import('../src/server/lib/db');
      const { revealHealthNote, saveHealthNote, withdrawHealthNoteConsent } = await import(
        '../src/server/services/health-notes'
      );

      const member = await makeMember('reveal-withdrawn');
      await saveHealthNote(member.id, 'Lower back', true);
      const session = await makeSession(instructorAId, new Date(Date.now() + 4 * 86_400_000));
      await db.booking.create({
        data: { userId: member.id, sessionId: session.id, status: 'booked' },
      });

      await expect(revealHealthNote(teacherAUserId, member.id, session.id)).resolves.toMatchObject({
        text: 'Lower back',
      });
      await withdrawHealthNoteConsent(member.id);
      await expect(revealHealthNote(teacherAUserId, member.id, session.id)).rejects.toMatchObject({
        status: 404,
      });
    });

    it('only flags members with a note, and never carries the text in the roster payload', async () => {
      const { db } = await import('../src/server/lib/db');
      const { saveHealthNote } = await import('../src/server/services/health-notes');
      const { instructorDay } = await import('../src/server/services/staff');

      const withNote = await makeMember('flag-yes');
      const withoutNote = await makeMember('flag-no');
      await saveHealthNote(withNote.id, 'Neck — no loaded flexion', true);

      const startsAt = new Date(Date.now() + 5 * 86_400_000);
      const session = await makeSession(instructorAId, startsAt);
      await db.booking.createMany({
        data: [
          { userId: withNote.id, sessionId: session.id, status: 'booked' },
          { userId: withoutNote.id, sessionId: session.id, status: 'booked' },
        ],
      });

      const [view] = await instructorDay(
        teacherAUserId,
        new Date(startsAt.getTime() - 3600_000),
        new Date(startsAt.getTime() + 3600_000),
      );
      const flagged = view.roster.find((m) => m.userId === withNote.id);
      const plain = view.roster.find((m) => m.userId === withoutNote.id);
      expect(flagged?.hasNote).toBe(true);
      expect(plain?.hasNote).toBe(false);
      expect(JSON.stringify(view)).not.toContain('Neck — no loaded flexion');
    });

    it("keeps another instructor's classes out of the day", async () => {
      const { instructorDay } = await import('../src/server/services/staff');
      const startsAt = new Date(Date.now() + 6 * 86_400_000);
      await makeSession(instructorBId, startsAt);

      const mine = await instructorDay(
        teacherAUserId,
        new Date(startsAt.getTime() - 3600_000),
        new Date(startsAt.getTime() + 3600_000),
      );
      expect(mine).toHaveLength(0);
    });
  });

  describe('owner metrics', () => {
    it('counts only active memberships in MRR, and only unexpired credits as liability', async () => {
      const { db } = await import('../src/server/lib/db');
      const { grantCredits } = await import('../src/server/services/credits');
      const { ownerMetrics } = await import('../src/server/services/staff');

      const before = await ownerMetrics();

      const activeMember = await makeMember('mrr-active');
      const frozenMember = await makeMember('mrr-frozen');
      const plan = await db.plan.findUniqueOrThrow({ where: { code: 'two' } });
      await db.membership.create({
        data: { userId: activeMember.id, planCode: 'two', status: 'active' },
      });
      await db.membership.create({
        data: { userId: frozenMember.id, planCode: 'two', status: 'frozen' },
      });

      // one live grant, one already lapsed — only the live one is a liability
      await db.$transaction(async (tx) => {
        await grantCredits(tx, activeMember.id, 5, 'pack_5', new Date(Date.now() + 86_400_000));
      });
      await db.$transaction(async (tx) => {
        await grantCredits(tx, activeMember.id, 3, 'weekly', new Date(Date.now() - 86_400_000));
      });

      const after = await ownerMetrics();
      expect(after.mrrCents - before.mrrCents).toBe(plan.weeklyPriceCents);
      expect(after.activeMembers - before.activeMembers).toBe(1);
      expect(after.outstandingCredits - before.outstandingCredits).toBe(5);
    });

    it('reports no fill rate before any class has run', async () => {
      const { ownerMetrics } = await import('../src/server/services/staff');
      // A Monday deep in the future: the week to date contains no sessions.
      const quietWeek = new Date('2031-01-06T00:00:00Z');
      const m = await ownerMetrics(quietWeek);
      expect(m.classesRun).toBe(0);
      expect(m.fillRate).toBeNull();
      expect(m.noShows).toBe(0);
    });
  });
});
