-- CreateEnum
CREATE TYPE "ShiftChangeKind" AS ENUM ('CHANGE', 'PRESENT');

-- AlterTable
ALTER TABLE "ShiftChange" ADD COLUMN     "kind" "ShiftChangeKind" NOT NULL DEFAULT 'CHANGE';
