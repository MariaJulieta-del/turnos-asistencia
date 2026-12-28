-- CreateTable
CREATE TABLE "ShiftChange" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "oldStartsAt" TIMESTAMP(3) NOT NULL,
    "oldEndsAt" TIMESTAMP(3) NOT NULL,
    "newStartsAt" TIMESTAMP(3) NOT NULL,
    "newEndsAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seenAt" TIMESTAMP(3),

    CONSTRAINT "ShiftChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShiftChange_seenAt_idx" ON "ShiftChange"("seenAt");

-- AddForeignKey
ALTER TABLE "ShiftChange" ADD CONSTRAINT "ShiftChange_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;
