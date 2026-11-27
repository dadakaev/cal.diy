CREATE TABLE "AminaManualRequest" (
 "ownerId" INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 "key" UUID NOT NULL,
 "hash" TEXT NOT NULL,
 "correlation" TEXT NOT NULL UNIQUE,
 "status" TEXT NOT NULL CHECK (status IN ('PROCESSING','BOOKED','SENDING','SENT','UNKNOWN','FAILED')),
 "start" TIMESTAMP(3) NOT NULL,
 "end" TIMESTAMP(3) NOT NULL,
 "bookingUid" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY ("ownerId","key")
);
CREATE INDEX "AminaManualRequest_owner_status" ON "AminaManualRequest" ("ownerId","status");
