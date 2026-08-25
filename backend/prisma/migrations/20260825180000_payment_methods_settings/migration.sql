-- AlterTable
ALTER TABLE "StoreSettings" ADD COLUMN IF NOT EXISTS "paymentMethods" TEXT NOT NULL DEFAULT 'UPI,Cards,Netbanking,Wallets';
