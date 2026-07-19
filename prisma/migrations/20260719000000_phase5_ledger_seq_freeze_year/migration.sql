-- AlterTable
ALTER TABLE "CreditLedger" ADD COLUMN     "seq" SERIAL NOT NULL;

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "freezeYear" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "CreditLedger_seq_key" ON "CreditLedger"("seq");

-- CreateIndex
CREATE INDEX "CreditLedger_userId_seq_idx" ON "CreditLedger"("userId", "seq" DESC);

