CREATE TABLE "InfraSettings" (
    "id" TEXT NOT NULL,
    "thresholds" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InfraSettings_pkey" PRIMARY KEY ("id")
);
