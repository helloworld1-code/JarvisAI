-- The weekly usage limit: a rolling week next to the 5-hour window. Existing rows start their week now, counting
-- what the current 5-hour window already used.
-- AlterTable
ALTER TABLE "usage_windows" ADD COLUMN     "week_started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "week_tokens" INTEGER NOT NULL DEFAULT 0;

UPDATE "usage_windows" SET "week_tokens" = "tokens" WHERE "started_at" + interval '5 hours' > now();
