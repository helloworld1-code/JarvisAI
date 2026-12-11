-- Answers keep the web pages they cite and the research run behind them; runs are kept so the app can pick one up after a refresh
-- AlterTable
ALTER TABLE "chat_messages" ADD COLUMN     "run" JSONB,
ADD COLUMN     "sources" JSONB;

-- CreateTable
CREATE TABLE "chat_runs" (
    "id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "events" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "chat_runs_user_id_created_at_idx" ON "chat_runs"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "chat_runs" ADD CONSTRAINT "chat_runs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

