-- Store coupon-aware refund breakup on refund tickets (pack fail / returns).
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "refundBreakupJson" JSONB;
