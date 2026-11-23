CREATE TABLE "StudioPageAsset" (
 "id" TEXT NOT NULL,
 "userId" INTEGER NOT NULL,
 "data" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "StudioPageAsset_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StudioPageAsset_userId_idx" ON "StudioPageAsset"("userId");
ALTER TABLE "StudioPageAsset" ADD CONSTRAINT "StudioPageAsset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
