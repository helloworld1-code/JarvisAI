-- Jarvis Code: each chat is either a normal chat or a Code chat
ALTER TABLE "chat_conversations" ADD COLUMN "mode" TEXT NOT NULL DEFAULT 'chat';
