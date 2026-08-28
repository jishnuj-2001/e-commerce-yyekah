-- Add channel to message send logs (email | sms)
ALTER TABLE "EmailSendLog" ADD COLUMN "channel" TEXT NOT NULL DEFAULT 'email';

CREATE INDEX "EmailSendLog_channel_createdAt_idx" ON "EmailSendLog"("channel", "createdAt");
