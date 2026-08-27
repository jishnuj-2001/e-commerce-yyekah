-- Must be its own migration: new enum values cannot be used in the same transaction.
ALTER TYPE "FulfillmentPackStatus" ADD VALUE IF NOT EXISTS 'PACKING';
