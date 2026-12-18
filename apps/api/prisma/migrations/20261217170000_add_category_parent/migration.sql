-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "parentId" UUID;

-- CreateIndex
CREATE INDEX "categories_householdId_parentId_idx" ON "categories"("householdId", "parentId");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
