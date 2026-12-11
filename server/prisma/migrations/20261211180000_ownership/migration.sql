-- AlterTable
ALTER TABLE "Investigation" ADD COLUMN     "ownerId" UUID;

-- CreateIndex
CREATE INDEX "Investigation_ownerId_updatedAt_idx" ON "Investigation"("ownerId", "updatedAt");

-- AddForeignKey
ALTER TABLE "Investigation" ADD CONSTRAINT "Investigation_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
