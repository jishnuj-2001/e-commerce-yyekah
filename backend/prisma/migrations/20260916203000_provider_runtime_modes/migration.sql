CREATE TABLE "ProviderRuntimeSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "envClass" TEXT NOT NULL,
    "paymentsMode" TEXT NOT NULL,
    "paymentsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "shippingMode" TEXT NOT NULL,
    "shippingEnabled" BOOLEAN NOT NULL DEFAULT true,
    "emailMode" TEXT NOT NULL,
    "emailEnabled" BOOLEAN NOT NULL DEFAULT true,
    "authMode" TEXT NOT NULL,
    "authEnabled" BOOLEAN NOT NULL DEFAULT true,
    "breakGlassReason" TEXT,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProviderRuntimeSettings_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Order" ADD COLUMN "paymentEnv" TEXT;
ALTER TABLE "Order" ADD COLUMN "paymentMode" TEXT;
ALTER TABLE "Shipment" ADD COLUMN "providerEnv" TEXT;
ALTER TABLE "Shipment" ADD COLUMN "providerMode" TEXT;
ALTER TABLE "EmailSendLog" ADD COLUMN "providerEnv" TEXT;
ALTER TABLE "EmailSendLog" ADD COLUMN "providerMode" TEXT;
