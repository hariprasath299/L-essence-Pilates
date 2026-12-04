-- Remove the founding-membership presale: the claim table, the founding plan,
-- the schedule/founding columns on Membership, and the enum values only the
-- presale used.
--
-- DESTRUCTIVE, and the code that runs against it must already be deployed:
-- anything built before this migration still selects the dropped columns.
-- Apply it together with the deploy that removes /presale, not before.
--
-- Fails by design if any membership still sits on the founding plan or in
-- pending_presale (the DELETE trips the plan foreign key; the enum cast has
-- no value to map to). Both were empty when this was written (2026-12-05).

-- DropTable
DROP TABLE "PresaleClaim";
DROP TYPE "PresaleStatus";

-- AlterTable (the unique index on stripeScheduleId goes with its column)
ALTER TABLE "Membership" DROP COLUMN "founding", DROP COLUMN "stripeScheduleId";
ALTER TABLE "Plan" DROP COLUMN "founding";

-- The founding plan row, while the foreign key still guards it
DELETE FROM "Plan" WHERE "code" = 'founding_two';

-- AlterEnum MembershipStatus: drop pending_presale
CREATE TYPE "MembershipStatus_new" AS ENUM ('active', 'frozen', 'past_due', 'cancelled');
ALTER TABLE "Membership" ALTER COLUMN "status" TYPE "MembershipStatus_new" USING ("status"::text::"MembershipStatus_new");
ALTER TYPE "MembershipStatus" RENAME TO "MembershipStatus_old";
ALTER TYPE "MembershipStatus_new" RENAME TO "MembershipStatus";
DROP TYPE "MembershipStatus_old";

-- AlterEnum PlanCode: drop founding_two. Both ends of the plan foreign key
-- change type, so it comes off first and goes back on after.
ALTER TABLE "Membership" DROP CONSTRAINT "Membership_planCode_fkey";
CREATE TYPE "PlanCode_new" AS ENUM ('one', 'two', 'unlimited');
ALTER TABLE "Plan" ALTER COLUMN "code" TYPE "PlanCode_new" USING ("code"::text::"PlanCode_new");
ALTER TABLE "Membership" ALTER COLUMN "planCode" TYPE "PlanCode_new" USING ("planCode"::text::"PlanCode_new");
ALTER TYPE "PlanCode" RENAME TO "PlanCode_old";
ALTER TYPE "PlanCode_new" RENAME TO "PlanCode";
DROP TYPE "PlanCode_old";
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_planCode_fkey" FOREIGN KEY ("planCode") REFERENCES "Plan"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
