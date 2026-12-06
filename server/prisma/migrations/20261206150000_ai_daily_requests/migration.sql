-- CreateTable
CREATE TABLE "ai_daily_requests" (
    "day" DATE NOT NULL,
    "user_id" TEXT NOT NULL,
    "requests" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ai_daily_requests_pkey" PRIMARY KEY ("day","user_id")
);

-- CreateIndex
CREATE INDEX "ai_daily_requests_day_idx" ON "ai_daily_requests"("day");

-- AddForeignKey
ALTER TABLE "ai_daily_requests" ADD CONSTRAINT "ai_daily_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
