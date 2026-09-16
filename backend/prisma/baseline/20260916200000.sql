-- YYEKAH reviewed schema baseline (UTF-8, no byte-order mark).
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('OWNER', 'ADMIN', 'OPS', 'VIEWER', 'CUSTOMER');

-- CreateEnum
CREATE TYPE "ProductStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CatalogOptionType" AS ENUM ('CATEGORY', 'COLLECTION', 'OCCASION', 'FABRIC', 'COLOR', 'SIZE', 'FIT', 'AUDIENCE');

-- CreateEnum
CREATE TYPE "AttributeUiType" AS ENUM ('TEXT', 'SELECT', 'MULTI_SELECT', 'SWATCH', 'BOOLEAN');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING_PAYMENT', 'PAID', 'CONFIRMED', 'CANCEL_REQUESTED', 'PACKED', 'PARTIALLY_SHIPPED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'FAILED_PAYMENT');

-- CreateEnum
CREATE TYPE "FulfillmentPackStatus" AS ENUM ('PLANNED', 'PICKING', 'PACKING', 'PACKED', 'LABELLED', 'SHIPPED', 'DELIVERED', 'EXCEPTION', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('NONE', 'PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "SupportTicketCategory" AS ENUM ('RETURN_REFUND', 'CANCEL_ORDER', 'DAMAGED_ITEM', 'WRONG_ITEM', 'DELIVERY_ISSUE', 'PAYMENT_ISSUE', 'OTHER');

-- CreateEnum
CREATE TYPE "SupportTicketType" AS ENUM ('RETURN', 'REFUND_REQUEST', 'SUPPORT');

-- CreateEnum
CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'AWAITING_SHIPMENT', 'RECEIVED', 'RESOLVED', 'CLOSED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReturnReason" AS ENUM ('SIZE_FIT', 'DEFECT', 'WRONG_ITEM', 'NOT_AS_DESCRIBED', 'CHANGE_OF_MIND', 'WANT_EXCHANGE');

-- CreateEnum
CREATE TYPE "InspectDisposition" AS ENUM ('RESTOCK', 'DAMAGED', 'REJECTED');

-- CreateEnum
CREATE TYPE "MarketReverseMode" AS ENUM ('RVP', 'SELF_SHIP', 'DISABLED');

-- CreateEnum
CREATE TYPE "CancelRefundMode" AS ENUM ('FINANCE_APPROVAL', 'AUTO_UNDER_LIMIT');

-- CreateEnum
CREATE TYPE "RefundTicketSource" AS ENUM ('CANCEL', 'RETURN', 'PACK_FAIL', 'SHORT_PICK', 'RTO', 'OTHER');

-- CreateEnum
CREATE TYPE "RvpStatus" AS ENUM ('NONE', 'CREATED', 'IN_TRANSIT', 'DELIVERED_TO_WAREHOUSE', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "LedgerDirection" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "ExpenseStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('GATEWAY_FEES', 'COURIER', 'ADS', 'RENT', 'PACKAGING', 'OTHER');

-- CreateEnum
CREATE TYPE "TicketMessageAuthor" AS ENUM ('CUSTOMER', 'STAFF', 'SYSTEM');

-- CreateEnum
CREATE TYPE "SaleScope" AS ENUM ('ALL', 'COLLECTION', 'CATEGORY', 'OCCASION');

-- CreateEnum
CREATE TYPE "StaffStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "CollectionStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'LIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ProductQuestionStatus" AS ENUM ('OPEN', 'ANSWERED', 'REJECTED');

-- CreateEnum
CREATE TYPE "InwardSource" AS ENUM ('PURCHASE', 'RETURN', 'RTO', 'OTHER');

-- CreateEnum
CREATE TYPE "InwardStatus" AS ENUM ('DRAFT', 'RECEIVED', 'QA_PASSED', 'QA_FAILED', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InwardLineQa" AS ENUM ('PASS', 'FAIL');

-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('CREATED', 'AWB_ASSIGNED', 'LABEL_READY', 'PICKUP_SCHEDULED', 'SHIPPED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DeliverySimStatus" AS ENUM ('RUNNING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CouponType" AS ENUM ('PERCENT', 'FIXED');

-- CreateEnum
CREATE TYPE "CouponAppliesTo" AS ENUM ('ALL', 'COLLECTION', 'PRODUCTS', 'CUSTOMERS');

-- CreateEnum
CREATE TYPE "StorefrontAnnouncementKind" AS ENUM ('CUSTOM', 'EDITION', 'OFFER', 'DELIVERY');

-- CreateEnum
CREATE TYPE "BannerLinkKind" AS ENUM ('SALE', 'COUPON');

-- CreateEnum
CREATE TYPE "AnnouncementType" AS ENUM ('COUPON', 'SALE', 'COLLECTION', 'OTHER');

-- CreateEnum
CREATE TYPE "AnnouncementCampaignStatus" AS ENUM ('DRAFT', 'SENDING', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AnnouncementDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "EmailSendOutcome" AS ENUM ('SENT', 'FAILED', 'MOCK', 'SKIPPED');

-- CreateEnum
CREATE TYPE "MarketStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "MarketPricingStrategy" AS ENUM ('AUTOMATIC', 'FIXED_RATE', 'MANUAL');

-- CreateEnum
CREATE TYPE "PriceRoundingRule" AS ENUM ('NONE', 'NEAREST', 'CEIL', 'FLOOR');

-- CreateEnum
CREATE TYPE "ShippingRateType" AS ENUM ('FLAT', 'WEIGHT', 'ORDER_SUBTOTAL');

-- CreateTable
CREATE TABLE "ConsoleRole" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "permissions" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConsoleRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "cognitoSub" TEXT,
    "customerCognitoSub" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "name" TEXT,
    "role" "StaffRole" NOT NULL DEFAULT 'CUSTOMER',
    "staffStatus" "StaffStatus" NOT NULL DEFAULT 'ACTIVE',
    "consoleRoleId" TEXT,
    "emailVerifiedAt" TIMESTAMP(3),
    "phoneVerifiedAt" TIMESTAMP(3),
    "announceEmailOptIn" BOOLEAN NOT NULL DEFAULT true,
    "returnRequestCount" INTEGER NOT NULL DEFAULT 0,
    "serialReturner" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpsAlert" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'info',
    "title" TEXT NOT NULL,
    "href" TEXT,
    "payload" JSONB,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpsAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorEmail" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OtpChallenge" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "provider" TEXT,
    "providerReqId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OtpChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Address" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "addressLine1" TEXT NOT NULL,
    "addressLine2" TEXT,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL DEFAULT 'IN',
    "type" TEXT NOT NULL DEFAULT 'Home',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Address_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "collection" TEXT,
    "occasion" TEXT,
    "fabric" TEXT,
    "color" TEXT,
    "audience" TEXT,
    "fit" TEXT,
    "categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "collections" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "occasions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "colors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "audiences" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "fits" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "fabrics" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "artisan" TEXT,
    "origin" TEXT,
    "badge" TEXT,
    "badges" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "care" TEXT,
    "measurementsJson" JSONB,
    "draftJson" JSONB,
    "lookProductIds" JSONB,
    "isOriginal" BOOLEAN NOT NULL DEFAULT false,
    "featuredRank" INTEGER NOT NULL DEFAULT 0,
    "status" "ProductStatus" NOT NULL DEFAULT 'DRAFT',
    "pricePaise" INTEGER NOT NULL,
    "compareAtPaise" INTEGER,
    "hsnCode" TEXT,
    "gstRateBps" INTEGER NOT NULL DEFAULT 500,
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reviewCount" INTEGER NOT NULL DEFAULT 0,
    "shadesJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Collection" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "status" "CollectionStatus" NOT NULL DEFAULT 'DRAFT',
    "periodCode" TEXT,
    "previewPath" TEXT,
    "editToken" TEXT,
    "editTokenAt" TIMESTAMP(3),
    "draftJson" JSONB,
    "publishAt" TIMESTAMP(3),
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "featuredOnHome" BOOLEAN NOT NULL DEFAULT false,
    "coverImageUrl" TEXT,
    "heroImageUrl" TEXT,
    "mobileHeroImageUrl" TEXT,
    "sectionsJson" JSONB,
    "lookJson" JSONB,
    "navLabel" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Collection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionProduct" (
    "id" TEXT NOT NULL,
    "collectionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CollectionProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModelProfile" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "imageUrl" TEXT,
    "description" TEXT,
    "badgeLabel" TEXT,
    "presentation" TEXT,
    "heightCm" INTEGER,
    "heightLabel" TEXT,
    "profileJson" JSONB,
    "useGenericAvatar" BOOLEAN NOT NULL DEFAULT false,
    "customFieldsJson" JSONB,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModelProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductModel" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "wearingSize" TEXT,
    "fitNote" TEXT,

    CONSTRAINT "ProductModel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BadgeDef" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "iconUrl" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BadgeDef_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductBadge" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "badgeId" TEXT NOT NULL,

    CONSTRAINT "ProductBadge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductInterest" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "userId" TEXT,
    "productId" TEXT NOT NULL,
    "variantId" TEXT,
    "size" TEXT,
    "collectionId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductInterest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductReview" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "userId" TEXT,
    "authorName" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "title" TEXT,
    "body" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT true,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductReviewImage" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "alt" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductReviewImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductQuestion" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT NOT NULL,
    "displayName" TEXT,
    "body" TEXT NOT NULL,
    "status" "ProductQuestionStatus" NOT NULL DEFAULT 'OPEN',
    "attachmentsJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductQuestionAnswer" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "attachmentsJson" JSONB,
    "staffUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductQuestionAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WishlistItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WishlistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedCartItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedCartItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogOption" (
    "id" TEXT NOT NULL,
    "type" "CatalogOptionType" NOT NULL,
    "label" TEXT NOT NULL,
    "hex" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttributeDefinition" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "multi" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "filterable" BOOLEAN NOT NULL DEFAULT true,
    "facetable" BOOLEAN NOT NULL DEFAULT true,
    "showOnPdp" BOOLEAN NOT NULL DEFAULT true,
    "showOnCard" BOOLEAN NOT NULL DEFAULT false,
    "primaryFacet" BOOLEAN NOT NULL DEFAULT false,
    "uiType" "AttributeUiType" NOT NULL DEFAULT 'MULTI_SELECT',
    "group" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttributeDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttributeOption" (
    "id" TEXT NOT NULL,
    "definitionId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "hex" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttributeOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaobjectDefinition" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "fieldSchema" JSONB,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "facetKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaobjectDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Metaobject" (
    "id" TEXT NOT NULL,
    "definitionId" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "fieldsJson" JSONB,
    "imageUrl" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Metaobject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductMetaobjectLink" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "metaobjectId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductMetaobjectLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductAttribute" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "definitionId" TEXT NOT NULL,
    "valuesJson" JSONB NOT NULL,

    CONSTRAINT "ProductAttribute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductAttributeValue" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "attributeId" TEXT NOT NULL,
    "definitionId" TEXT NOT NULL,
    "value" TEXT NOT NULL,

    CONSTRAINT "ProductAttributeValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeasurementFieldDef" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MeasurementFieldDef_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SizeChartPreset" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'cm',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "valuesJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SizeChartPreset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductImage" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "alt" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductVariant" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "onHand" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "lowStockAt" INTEGER NOT NULL DEFAULT 2,

    CONSTRAINT "ProductVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Warehouse" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "phone" TEXT,
    "email" TEXT,
    "line1" TEXT NOT NULL,
    "line2" TEXT,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'India',
    "shiprocketPickupName" TEXT,
    "contactPersonName" TEXT,
    "registeredName" TEXT,
    "returnSameAsPickup" BOOLEAN NOT NULL DEFAULT true,
    "returnLine1" TEXT,
    "returnPincode" TEXT,
    "returnCity" TEXT,
    "returnState" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockLevel" (
    "id" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "onHand" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "lowStockAt" INTEGER NOT NULL DEFAULT 2,

    CONSTRAINT "StockLevel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryAdjustment" (
    "id" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "warehouseId" TEXT,
    "delta" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InwardReceipt" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "source" "InwardSource" NOT NULL DEFAULT 'PURCHASE',
    "status" "InwardStatus" NOT NULL DEFAULT 'DRAFT',
    "warehouseId" TEXT NOT NULL,
    "supportTicketId" TEXT,
    "orderId" TEXT,
    "note" TEXT,
    "qaNote" TEXT,
    "qaBy" TEXT,
    "postedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InwardReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InwardLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "orderItemId" TEXT,
    "qaResult" "InwardLineQa",
    "failReason" TEXT,

    CONSTRAINT "InwardLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Shipment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "fulfillmentPackId" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'simulator',
    "externalShipmentId" TEXT,
    "awbCode" TEXT,
    "courierName" TEXT,
    "labelHtml" TEXT,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'CREATED',
    "pickupScheduledAt" TIMESTAMP(3),
    "pickupExternalId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Shipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FulfillmentPack" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "status" "FulfillmentPackStatus" NOT NULL DEFAULT 'PLANNED',
    "estimatedDays" INTEGER,
    "shippingListPaise" INTEGER NOT NULL DEFAULT 0,
    "shippingPaise" INTEGER NOT NULL DEFAULT 0,
    "awbCode" TEXT,
    "exceptionNote" TEXT,
    "packageType" TEXT,
    "packageTypeCustom" TEXT,
    "packageWeightG" INTEGER,
    "packageLengthCm" INTEGER,
    "packageWidthCm" INTEGER,
    "packageHeightCm" INTEGER,
    "failIntentReason" TEXT,
    "failIntentRestock" JSONB,
    "failIntentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FulfillmentPack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PackLine" (
    "id" TEXT NOT NULL,
    "packId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "failedQty" INTEGER NOT NULL DEFAULT 0,
    "failReason" TEXT,

    CONSTRAINT "PackLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShipmentScan" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "awbCode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "statusType" TEXT,
    "location" TEXT,
    "instructions" TEXT,
    "scannedAt" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'webhook',
    "rawJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShipmentScan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliverySimulationRun" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT,
    "ticketId" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'FORWARD',
    "awbCode" TEXT NOT NULL,
    "stepIndex" INTEGER NOT NULL DEFAULT 0,
    "status" "DeliverySimStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "lastError" TEXT,

    CONSTRAINT "DeliverySimulationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarehouseReassignment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "fromWarehouseId" TEXT,
    "toWarehouseId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WarehouseReassignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "subtotalPaise" INTEGER NOT NULL,
    "shippingListPaise" INTEGER NOT NULL DEFAULT 0,
    "shippingPaise" INTEGER NOT NULL DEFAULT 0,
    "shippingDiscountPaise" INTEGER NOT NULL DEFAULT 0,
    "discountPaise" INTEGER NOT NULL DEFAULT 0,
    "totalPaise" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "marketId" TEXT,
    "presentmentCurrency" TEXT,
    "chargeCurrency" TEXT,
    "fxRateUsed" DOUBLE PRECISION,
    "shippingName" TEXT,
    "shippingLine1" TEXT,
    "shippingLine2" TEXT,
    "shippingCity" TEXT,
    "shippingState" TEXT,
    "shippingPincode" TEXT,
    "trackingNumber" TEXT,
    "courier" TEXT,
    "notes" TEXT,
    "paymentLinkUrl" TEXT,
    "razorpayOrderId" TEXT,
    "razorpayPaymentId" TEXT,
    "paymentMethod" TEXT,
    "paidAt" TIMESTAMP(3),
    "couponCode" TEXT,
    "invoiceUrl" TEXT,
    "invoiceKey" TEXT,
    "taxInvoiceNumber" TEXT,
    "refundStatus" "RefundStatus" NOT NULL DEFAULT 'NONE',
    "refundAmountPaise" INTEGER,
    "refundedAt" TIMESTAMP(3),
    "razorpayRefundId" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "fulfillmentWarehouseId" TEXT,
    "estimatedDeliveryDays" INTEGER,
    "fulfillmentPlanJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Market" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "status" "MarketStatus" NOT NULL DEFAULT 'INACTIVE',
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "countryCodes" TEXT[],
    "currencyCode" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Market_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketDeliverySettings" (
    "id" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "freeShippingMinMinor" INTEGER,
    "flatShippingMinor" INTEGER NOT NULL DEFAULT 9900,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketDeliverySettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketCommercePolicy" (
    "id" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "cancelUntilStatus" "OrderStatus" NOT NULL DEFAULT 'CONFIRMED',
    "cancelRefundMode" "CancelRefundMode" NOT NULL DEFAULT 'FINANCE_APPROVAL',
    "autoRefundMaxMinor" INTEGER,
    "returnsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "returnWindowDays" INTEGER NOT NULL DEFAULT 1,
    "returnShipBackDays" INTEGER NOT NULL DEFAULT 7,
    "reverseMode" "MarketReverseMode" NOT NULL DEFAULT 'RVP',
    "reversePickupFeeMinor" INTEGER NOT NULL DEFAULT 0,
    "freeReturnReasonsJson" JSONB NOT NULL DEFAULT '[]',
    "refundOriginalShippingOnFullReturn" BOOLEAN NOT NULL DEFAULT true,
    "refundDuties" BOOLEAN NOT NULL DEFAULT false,
    "rvpQcEnabled" BOOLEAN NOT NULL DEFAULT true,
    "exchangePreferred" BOOLEAN NOT NULL DEFAULT true,
    "restockingFeeMinor" INTEGER NOT NULL DEFAULT 0,
    "serialReturnerWindowDays" INTEGER,
    "serialReturnerFeeBumpMinor" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketCommercePolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketPricingSettings" (
    "id" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "strategy" "MarketPricingStrategy" NOT NULL DEFAULT 'AUTOMATIC',
    "fixedRate" DOUBLE PRECISION,
    "priceAdjustmentPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "roundingRule" "PriceRoundingRule" NOT NULL DEFAULT 'NEAREST',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketPricingSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductMarketPrice" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "compareAtMinor" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductMarketPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShippingProfile" (
    "id" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShippingProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShippingZone" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "countryCodes" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShippingZone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShippingRate" (
    "id" TEXT NOT NULL,
    "zoneId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "ShippingRateType" NOT NULL DEFAULT 'FLAT',
    "priceMinor" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShippingRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketTaxSettings" (
    "id" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "taxInclusive" BOOLEAN NOT NULL DEFAULT true,
    "ratePercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "dutiesAtDelivery" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketTaxSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderStatusEvent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderStatusEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "variantId" TEXT,
    "productId" TEXT,
    "productName" TEXT NOT NULL,
    "imageUrl" TEXT,
    "size" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPaise" INTEGER NOT NULL,
    "compareAtPaise" INTEGER,
    "fulfillmentWarehouseId" TEXT,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FulfillmentSession" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "packId" TEXT NOT NULL,
    "phase" TEXT NOT NULL DEFAULT 'PICKING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FulfillmentSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FulfillmentLineProgress" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "pickedQty" INTEGER NOT NULL DEFAULT 0,
    "packedQty" INTEGER NOT NULL DEFAULT 0,
    "pickedAt" TIMESTAMP(3),
    "packedAt" TIMESTAMP(3),

    CONSTRAINT "FulfillmentLineProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Coupon" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT,
    "type" "CouponType" NOT NULL,
    "value" INTEGER NOT NULL,
    "minSubtotalPaise" INTEGER NOT NULL DEFAULT 0,
    "usageLimit" INTEGER,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "autoApply" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "appliesTo" "CouponAppliesTo" NOT NULL DEFAULT 'ALL',
    "targetIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "marketId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorefrontAnnouncement" (
    "id" TEXT NOT NULL,
    "kind" "StorefrontAnnouncementKind" NOT NULL DEFAULT 'CUSTOM',
    "text" TEXT NOT NULL,
    "link" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StorefrontAnnouncement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Banner" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "imageUrl" TEXT NOT NULL,
    "ctaLabel" TEXT,
    "ctaHref" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "linkKind" "BannerLinkKind",
    "linkId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Banner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaleWindow" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "label" TEXT,
    "scope" "SaleScope" NOT NULL DEFAULT 'ALL',
    "target" TEXT,
    "percentOff" INTEGER NOT NULL,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SaleWindow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportTicket" (
    "id" TEXT NOT NULL,
    "ticketNumber" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "type" "SupportTicketType" NOT NULL DEFAULT 'SUPPORT',
    "category" "SupportTicketCategory" NOT NULL DEFAULT 'OTHER',
    "returnReason" "ReturnReason",
    "message" TEXT NOT NULL,
    "itemsJson" JSONB,
    "attachmentsJson" JSONB,
    "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
    "approvedAt" TIMESTAMP(3),
    "shipByAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "inspectedAt" TIMESTAMP(3),
    "disposition" "InspectDisposition",
    "refundAmountPaise" INTEGER,
    "refundBreakupJson" JSONB,
    "razorpayRefundId" TEXT,
    "returnLabelAwb" TEXT,
    "returnShipmentExternalId" TEXT,
    "rvpStatus" "RvpStatus" NOT NULL DEFAULT 'NONE',
    "reverseFeePaise" INTEGER,
    "marketId" TEXT,
    "refundSource" "RefundTicketSource",
    "relatedReturnId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportTicketMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "authorKind" "TicketMessageAuthor" NOT NULL,
    "authorUserId" TEXT,
    "body" TEXT NOT NULL,
    "attachmentsJson" JSONB,
    "emailedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportTicketMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnouncementCampaign" (
    "id" TEXT NOT NULL,
    "type" "AnnouncementType" NOT NULL,
    "subject" TEXT NOT NULL,
    "bodyText" TEXT NOT NULL,
    "couponId" TEXT,
    "saleWindowId" TEXT,
    "collectionId" TEXT,
    "ctaLabel" TEXT,
    "ctaHref" TEXT,
    "status" "AnnouncementCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "total" INTEGER NOT NULL DEFAULT 0,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "succeeded" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnnouncementCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnouncementDelivery" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT NOT NULL,
    "status" "AnnouncementDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "errorMessage" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnnouncementDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashLedgerEntry" (
    "id" TEXT NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "orderId" TEXT,
    "razorpayPaymentId" TEXT,
    "razorpayRefundId" TEXT,
    "expenseId" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditNote" (
    "id" TEXT NOT NULL,
    "creditNoteNumber" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "supportTicketId" TEXT,
    "amountPaise" INTEGER NOT NULL,
    "taxablePaise" INTEGER NOT NULL DEFAULT 0,
    "cgstPaise" INTEGER NOT NULL DEFAULT 0,
    "sgstPaise" INTEGER NOT NULL DEFAULT 0,
    "igstPaise" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT,
    "razorpayRefundId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankAccount" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "bankName" TEXT,
    "accountLast4" TEXT,
    "ifsc" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BankAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GatewaySettlement" (
    "id" TEXT NOT NULL,
    "razorpaySettlementId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "feesPaise" INTEGER NOT NULL DEFAULT 0,
    "taxPaise" INTEGER NOT NULL DEFAULT 0,
    "refundsPaise" INTEGER NOT NULL DEFAULT 0,
    "settledAt" TIMESTAMP(3),
    "utr" TEXT,
    "bankAccountId" TEXT,
    "matchedAt" TIMESTAMP(3),
    "notes" TEXT,
    "rawJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GatewaySettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "note" TEXT,
    "category" "ExpenseCategory" NOT NULL DEFAULT 'OTHER',
    "vendorName" TEXT,
    "vendorGstin" TEXT,
    "billNumber" TEXT,
    "billDate" TIMESTAMP(3),
    "taxablePaise" INTEGER,
    "cgstPaise" INTEGER NOT NULL DEFAULT 0,
    "sgstPaise" INTEGER NOT NULL DEFAULT 0,
    "igstPaise" INTEGER NOT NULL DEFAULT 0,
    "itcEligible" BOOLEAN NOT NULL DEFAULT false,
    "billUrl" TEXT,
    "status" "ExpenseStatus" NOT NULL DEFAULT 'SUBMITTED',
    "submittedById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteContent" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteContent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "storeName" TEXT DEFAULT 'YYEKAH',
    "supportEmail" TEXT,
    "supportPhone" TEXT,
    "gstin" TEXT,
    "freeShippingMinPaise" INTEGER NOT NULL DEFAULT 100000,
    "flatShippingPaise" INTEGER NOT NULL DEFAULT 9900,
    "announcement" TEXT,
    "defaultCourier" TEXT NOT NULL DEFAULT 'Delhivery',
    "returnWindowDays" INTEGER NOT NULL DEFAULT 7,
    "returnShipBackDays" INTEGER NOT NULL DEFAULT 7,
    "legalEntityName" TEXT,
    "registeredAddress" TEXT,
    "pan" TEXT,
    "grievanceOfficerName" TEXT,
    "grievanceOfficerDesignation" TEXT,
    "grievanceOfficerEmail" TEXT,
    "grievanceOfficerPhone" TEXT,
    "paymentMethods" TEXT NOT NULL DEFAULT 'UPI,Cards,Netbanking,Wallets',
    "brandAccent" TEXT NOT NULL DEFAULT '#0A0A0A',
    "brandBackground" TEXT NOT NULL DEFAULT '#FFFFFF',
    "aboutBody" TEXT,
    "navJson" JSONB,
    "maintenanceMode" BOOLEAN NOT NULL DEFAULT false,
    "checkoutPaused" BOOLEAN NOT NULL DEFAULT false,
    "awbPaused" BOOLEAN NOT NULL DEFAULT false,
    "showInterestEnabled" BOOLEAN NOT NULL DEFAULT true,
    "reviewsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "cookieBannerEnabled" BOOLEAN NOT NULL DEFAULT false,
    "invoiceNextSeq" INTEGER NOT NULL DEFAULT 1,
    "backupMarketId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerNote" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessedWebhookEvent" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'razorpay',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProcessedWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "categoryEnabled" JSONB NOT NULL DEFAULT '{}',
    "eventEnabled" JSONB NOT NULL DEFAULT '{}',
    "outboundPaused" BOOLEAN NOT NULL DEFAULT false,
    "fromName" TEXT,
    "fromAddress" TEXT,
    "logoUrl" TEXT,
    "requireTrackingForShipped" BOOLEAN NOT NULL DEFAULT true,
    "supportReplyEmailDefault" BOOLEAN NOT NULL DEFAULT true,
    "dailySoftCap" INTEGER NOT NULL DEFAULT 80,
    "otpMaxPerHour" INTEGER,
    "otpMaxPerDay" INTEGER,
    "fromAddresses" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InfraSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "thresholds" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InfraSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProviderUsageSnapshot" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "env" TEXT NOT NULL DEFAULT 'dev',
    "metrics" JSONB NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'info',
    "polledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProviderUsageSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailSendLog" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'email',
    "outcome" "EmailSendOutcome" NOT NULL,
    "toEmail" TEXT NOT NULL,
    "subject" TEXT,
    "error" TEXT,
    "providerId" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailSendLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ConsoleRole_name_key" ON "ConsoleRole"("name");

-- CreateIndex
CREATE UNIQUE INDEX "User_cognitoSub_key" ON "User"("cognitoSub");

-- CreateIndex
CREATE UNIQUE INDEX "User_customerCognitoSub_key" ON "User"("customerCognitoSub");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE INDEX "OpsAlert_createdAt_idx" ON "OpsAlert"("createdAt");

-- CreateIndex
CREATE INDEX "OpsAlert_readAt_idx" ON "OpsAlert"("readAt");

-- CreateIndex
CREATE INDEX "OpsAlert_type_createdAt_idx" ON "OpsAlert"("type", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_createdAt_idx" ON "AuditEvent"("createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_entity_entityId_idx" ON "AuditEvent"("entity", "entityId");

-- CreateIndex
CREATE INDEX "AuditEvent_actorId_createdAt_idx" ON "AuditEvent"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "OtpChallenge_destination_channel_idx" ON "OtpChallenge"("destination", "channel");

-- CreateIndex
CREATE INDEX "OtpChallenge_expiresAt_idx" ON "OtpChallenge"("expiresAt");

-- CreateIndex
CREATE INDEX "Address_userId_idx" ON "Address"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_slug_key" ON "Product"("slug");

-- CreateIndex
CREATE INDEX "Product_collection_idx" ON "Product"("collection");

-- CreateIndex
CREATE INDEX "Product_occasion_idx" ON "Product"("occasion");

-- CreateIndex
CREATE INDEX "Product_category_idx" ON "Product"("category");

-- CreateIndex
CREATE INDEX "Product_featuredRank_idx" ON "Product"("featuredRank");

-- CreateIndex
CREATE UNIQUE INDEX "Collection_slug_key" ON "Collection"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Collection_periodCode_key" ON "Collection"("periodCode");

-- CreateIndex
CREATE UNIQUE INDEX "Collection_previewPath_key" ON "Collection"("previewPath");

-- CreateIndex
CREATE UNIQUE INDEX "Collection_editToken_key" ON "Collection"("editToken");

-- CreateIndex
CREATE INDEX "Collection_status_featuredOnHome_idx" ON "Collection"("status", "featuredOnHome");

-- CreateIndex
CREATE INDEX "Collection_publishAt_idx" ON "Collection"("publishAt");

-- CreateIndex
CREATE INDEX "Collection_startsAt_idx" ON "Collection"("startsAt");

-- CreateIndex
CREATE INDEX "CollectionProduct_productId_idx" ON "CollectionProduct"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "CollectionProduct_collectionId_productId_key" ON "CollectionProduct"("collectionId", "productId");

-- CreateIndex
CREATE INDEX "ProductModel_modelId_idx" ON "ProductModel"("modelId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductModel_productId_modelId_key" ON "ProductModel"("productId", "modelId");

-- CreateIndex
CREATE UNIQUE INDEX "BadgeDef_slug_key" ON "BadgeDef"("slug");

-- CreateIndex
CREATE INDEX "ProductBadge_badgeId_idx" ON "ProductBadge"("badgeId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductBadge_productId_badgeId_key" ON "ProductBadge"("productId", "badgeId");

-- CreateIndex
CREATE INDEX "ProductInterest_productId_createdAt_idx" ON "ProductInterest"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "ProductInterest_email_idx" ON "ProductInterest"("email");

-- CreateIndex
CREATE INDEX "ProductInterest_collectionId_idx" ON "ProductInterest"("collectionId");

-- CreateIndex
CREATE INDEX "ProductReview_productId_createdAt_idx" ON "ProductReview"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "ProductReview_userId_idx" ON "ProductReview"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductReview_userId_productId_key" ON "ProductReview"("userId", "productId");

-- CreateIndex
CREATE INDEX "ProductReviewImage_reviewId_idx" ON "ProductReviewImage"("reviewId");

-- CreateIndex
CREATE INDEX "ProductQuestion_productId_status_createdAt_idx" ON "ProductQuestion"("productId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ProductQuestion_status_createdAt_idx" ON "ProductQuestion"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ProductQuestion_userId_status_createdAt_idx" ON "ProductQuestion"("userId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductQuestionAnswer_questionId_key" ON "ProductQuestionAnswer"("questionId");

-- CreateIndex
CREATE INDEX "WishlistItem_userId_idx" ON "WishlistItem"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "WishlistItem_userId_productId_key" ON "WishlistItem"("userId", "productId");

-- CreateIndex
CREATE INDEX "SavedCartItem_userId_idx" ON "SavedCartItem"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "SavedCartItem_userId_productId_size_key" ON "SavedCartItem"("userId", "productId", "size");

-- CreateIndex
CREATE INDEX "CatalogOption_type_active_idx" ON "CatalogOption"("type", "active");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogOption_type_label_key" ON "CatalogOption"("type", "label");

-- CreateIndex
CREATE UNIQUE INDEX "AttributeDefinition_key_key" ON "AttributeDefinition"("key");

-- CreateIndex
CREATE INDEX "AttributeOption_definitionId_active_idx" ON "AttributeOption"("definitionId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "AttributeOption_definitionId_value_key" ON "AttributeOption"("definitionId", "value");

-- CreateIndex
CREATE UNIQUE INDEX "MetaobjectDefinition_type_key" ON "MetaobjectDefinition"("type");

-- CreateIndex
CREATE INDEX "Metaobject_definitionId_active_idx" ON "Metaobject"("definitionId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "Metaobject_definitionId_handle_key" ON "Metaobject"("definitionId", "handle");

-- CreateIndex
CREATE INDEX "ProductMetaobjectLink_metaobjectId_idx" ON "ProductMetaobjectLink"("metaobjectId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductMetaobjectLink_productId_metaobjectId_key" ON "ProductMetaobjectLink"("productId", "metaobjectId");

-- CreateIndex
CREATE INDEX "ProductAttribute_definitionId_idx" ON "ProductAttribute"("definitionId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductAttribute_productId_definitionId_key" ON "ProductAttribute"("productId", "definitionId");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_definitionId_value_idx" ON "ProductAttributeValue"("definitionId", "value");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_productId_idx" ON "ProductAttributeValue"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductAttributeValue_attributeId_value_key" ON "ProductAttributeValue"("attributeId", "value");

-- CreateIndex
CREATE UNIQUE INDEX "MeasurementFieldDef_key_key" ON "MeasurementFieldDef"("key");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_sku_key" ON "ProductVariant"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_productId_size_key" ON "ProductVariant"("productId", "size");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_code_key" ON "Warehouse"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_shiprocketPickupName_key" ON "Warehouse"("shiprocketPickupName");

-- CreateIndex
CREATE INDEX "StockLevel_variantId_idx" ON "StockLevel"("variantId");

-- CreateIndex
CREATE UNIQUE INDEX "StockLevel_warehouseId_variantId_key" ON "StockLevel"("warehouseId", "variantId");

-- CreateIndex
CREATE INDEX "InventoryAdjustment_warehouseId_idx" ON "InventoryAdjustment"("warehouseId");

-- CreateIndex
CREATE INDEX "InventoryAdjustment_createdAt_idx" ON "InventoryAdjustment"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "InwardReceipt_number_key" ON "InwardReceipt"("number");

-- CreateIndex
CREATE INDEX "InwardReceipt_status_source_createdAt_idx" ON "InwardReceipt"("status", "source", "createdAt");

-- CreateIndex
CREATE INDEX "InwardReceipt_warehouseId_idx" ON "InwardReceipt"("warehouseId");

-- CreateIndex
CREATE INDEX "InwardReceipt_supportTicketId_idx" ON "InwardReceipt"("supportTicketId");

-- CreateIndex
CREATE INDEX "InwardReceipt_orderId_idx" ON "InwardReceipt"("orderId");

-- CreateIndex
CREATE INDEX "InwardLine_receiptId_idx" ON "InwardLine"("receiptId");

-- CreateIndex
CREATE INDEX "InwardLine_variantId_idx" ON "InwardLine"("variantId");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_fulfillmentPackId_key" ON "Shipment"("fulfillmentPackId");

-- CreateIndex
CREATE INDEX "Shipment_orderId_idx" ON "Shipment"("orderId");

-- CreateIndex
CREATE INDEX "Shipment_warehouseId_idx" ON "Shipment"("warehouseId");

-- CreateIndex
CREATE INDEX "Shipment_awbCode_idx" ON "Shipment"("awbCode");

-- CreateIndex
CREATE INDEX "FulfillmentPack_orderId_status_idx" ON "FulfillmentPack"("orderId", "status");

-- CreateIndex
CREATE INDEX "FulfillmentPack_warehouseId_status_idx" ON "FulfillmentPack"("warehouseId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "FulfillmentPack_orderId_sequence_key" ON "FulfillmentPack"("orderId", "sequence");

-- CreateIndex
CREATE INDEX "PackLine_orderItemId_idx" ON "PackLine"("orderItemId");

-- CreateIndex
CREATE UNIQUE INDEX "PackLine_packId_orderItemId_key" ON "PackLine"("packId", "orderItemId");

-- CreateIndex
CREATE INDEX "ShipmentScan_shipmentId_scannedAt_idx" ON "ShipmentScan"("shipmentId", "scannedAt");

-- CreateIndex
CREATE INDEX "ShipmentScan_awbCode_idx" ON "ShipmentScan"("awbCode");

-- CreateIndex
CREATE INDEX "DeliverySimulationRun_status_startedAt_idx" ON "DeliverySimulationRun"("status", "startedAt");

-- CreateIndex
CREATE INDEX "DeliverySimulationRun_shipmentId_idx" ON "DeliverySimulationRun"("shipmentId");

-- CreateIndex
CREATE INDEX "DeliverySimulationRun_ticketId_idx" ON "DeliverySimulationRun"("ticketId");

-- CreateIndex
CREATE INDEX "DeliverySimulationRun_kind_idx" ON "DeliverySimulationRun"("kind");

-- CreateIndex
CREATE INDEX "WarehouseReassignment_orderId_createdAt_idx" ON "WarehouseReassignment"("orderId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_orderNumber_key" ON "Order"("orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Order_razorpayOrderId_key" ON "Order"("razorpayOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_taxInvoiceNumber_key" ON "Order"("taxInvoiceNumber");

-- CreateIndex
CREATE INDEX "Order_fulfillmentWarehouseId_status_idx" ON "Order"("fulfillmentWarehouseId", "status");

-- CreateIndex
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Order_createdAt_idx" ON "Order"("createdAt");

-- CreateIndex
CREATE INDEX "Order_userId_idx" ON "Order"("userId");

-- CreateIndex
CREATE INDEX "Order_email_idx" ON "Order"("email");

-- CreateIndex
CREATE INDEX "Order_marketId_idx" ON "Order"("marketId");

-- CreateIndex
CREATE UNIQUE INDEX "Market_handle_key" ON "Market"("handle");

-- CreateIndex
CREATE INDEX "Market_status_isPrimary_idx" ON "Market"("status", "isPrimary");

-- CreateIndex
CREATE UNIQUE INDEX "MarketDeliverySettings_marketId_key" ON "MarketDeliverySettings"("marketId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketCommercePolicy_marketId_key" ON "MarketCommercePolicy"("marketId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketPricingSettings_marketId_key" ON "MarketPricingSettings"("marketId");

-- CreateIndex
CREATE INDEX "ProductMarketPrice_marketId_idx" ON "ProductMarketPrice"("marketId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductMarketPrice_productId_marketId_key" ON "ProductMarketPrice"("productId", "marketId");

-- CreateIndex
CREATE INDEX "ShippingProfile_marketId_idx" ON "ShippingProfile"("marketId");

-- CreateIndex
CREATE INDEX "ShippingZone_profileId_idx" ON "ShippingZone"("profileId");

-- CreateIndex
CREATE INDEX "ShippingRate_zoneId_idx" ON "ShippingRate"("zoneId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketTaxSettings_marketId_key" ON "MarketTaxSettings"("marketId");

-- CreateIndex
CREATE INDEX "OrderStatusEvent_orderId_createdAt_idx" ON "OrderStatusEvent"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderItem_fulfillmentWarehouseId_idx" ON "OrderItem"("fulfillmentWarehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "FulfillmentSession_packId_key" ON "FulfillmentSession"("packId");

-- CreateIndex
CREATE INDEX "FulfillmentSession_orderId_idx" ON "FulfillmentSession"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "FulfillmentLineProgress_sessionId_orderItemId_key" ON "FulfillmentLineProgress"("sessionId", "orderItemId");

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_code_key" ON "Coupon"("code");

-- CreateIndex
CREATE INDEX "Coupon_marketId_idx" ON "Coupon"("marketId");

-- CreateIndex
CREATE INDEX "StorefrontAnnouncement_active_priority_idx" ON "StorefrontAnnouncement"("active", "priority");

-- CreateIndex
CREATE INDEX "SaleWindow_active_startsAt_endsAt_idx" ON "SaleWindow"("active", "startsAt", "endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "SupportTicket_ticketNumber_key" ON "SupportTicket"("ticketNumber");

-- CreateIndex
CREATE UNIQUE INDEX "SupportTicket_razorpayRefundId_key" ON "SupportTicket"("razorpayRefundId");

-- CreateIndex
CREATE INDEX "SupportTicket_userId_createdAt_idx" ON "SupportTicket"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "SupportTicket_orderId_idx" ON "SupportTicket"("orderId");

-- CreateIndex
CREATE INDEX "SupportTicket_type_status_idx" ON "SupportTicket"("type", "status");

-- CreateIndex
CREATE INDEX "SupportTicket_marketId_idx" ON "SupportTicket"("marketId");

-- CreateIndex
CREATE INDEX "SupportTicket_category_status_idx" ON "SupportTicket"("category", "status");

-- CreateIndex
CREATE INDEX "SupportTicketMessage_ticketId_createdAt_idx" ON "SupportTicketMessage"("ticketId", "createdAt");

-- CreateIndex
CREATE INDEX "AnnouncementCampaign_status_createdAt_idx" ON "AnnouncementCampaign"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AnnouncementDelivery_campaignId_status_idx" ON "AnnouncementDelivery"("campaignId", "status");

-- CreateIndex
CREATE INDEX "AnnouncementDelivery_email_idx" ON "AnnouncementDelivery"("email");

-- CreateIndex
CREATE UNIQUE INDEX "CashLedgerEntry_razorpayRefundId_key" ON "CashLedgerEntry"("razorpayRefundId");

-- CreateIndex
CREATE UNIQUE INDEX "CashLedgerEntry_expenseId_key" ON "CashLedgerEntry"("expenseId");

-- CreateIndex
CREATE INDEX "CashLedgerEntry_createdAt_idx" ON "CashLedgerEntry"("createdAt");

-- CreateIndex
CREATE INDEX "CashLedgerEntry_direction_createdAt_idx" ON "CashLedgerEntry"("direction", "createdAt");

-- CreateIndex
CREATE INDEX "CashLedgerEntry_orderId_idx" ON "CashLedgerEntry"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "CreditNote_creditNoteNumber_key" ON "CreditNote"("creditNoteNumber");

-- CreateIndex
CREATE UNIQUE INDEX "CreditNote_supportTicketId_key" ON "CreditNote"("supportTicketId");

-- CreateIndex
CREATE INDEX "CreditNote_orderId_createdAt_idx" ON "CreditNote"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "CreditNote_createdAt_idx" ON "CreditNote"("createdAt");

-- CreateIndex
CREATE INDEX "BankAccount_active_idx" ON "BankAccount"("active");

-- CreateIndex
CREATE UNIQUE INDEX "GatewaySettlement_razorpaySettlementId_key" ON "GatewaySettlement"("razorpaySettlementId");

-- CreateIndex
CREATE INDEX "GatewaySettlement_settledAt_idx" ON "GatewaySettlement"("settledAt");

-- CreateIndex
CREATE INDEX "GatewaySettlement_bankAccountId_idx" ON "GatewaySettlement"("bankAccountId");

-- CreateIndex
CREATE INDEX "Expense_status_createdAt_idx" ON "Expense"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Expense_category_createdAt_idx" ON "Expense"("category", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SiteContent_key_key" ON "SiteContent"("key");

-- CreateIndex
CREATE INDEX "CustomerNote_email_idx" ON "CustomerNote"("email");

-- CreateIndex
CREATE INDEX "ProcessedWebhookEvent_createdAt_idx" ON "ProcessedWebhookEvent"("createdAt");

-- CreateIndex
CREATE INDEX "ProviderUsageSnapshot_provider_polledAt_idx" ON "ProviderUsageSnapshot"("provider", "polledAt");

-- CreateIndex
CREATE INDEX "EmailSendLog_category_event_createdAt_idx" ON "EmailSendLog"("category", "event", "createdAt");

-- CreateIndex
CREATE INDEX "EmailSendLog_channel_createdAt_idx" ON "EmailSendLog"("channel", "createdAt");

-- CreateIndex
CREATE INDEX "EmailSendLog_createdAt_idx" ON "EmailSendLog"("createdAt");

-- CreateIndex
CREATE INDEX "EmailSendLog_outcome_createdAt_idx" ON "EmailSendLog"("outcome", "createdAt");

-- CreateIndex
CREATE INDEX "EmailSendLog_toEmail_event_createdAt_idx" ON "EmailSendLog"("toEmail", "event", "createdAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_consoleRoleId_fkey" FOREIGN KEY ("consoleRoleId") REFERENCES "ConsoleRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Address" ADD CONSTRAINT "Address_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionProduct" ADD CONSTRAINT "CollectionProduct_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionProduct" ADD CONSTRAINT "CollectionProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductModel" ADD CONSTRAINT "ProductModel_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductModel" ADD CONSTRAINT "ProductModel_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "ModelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductBadge" ADD CONSTRAINT "ProductBadge_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductBadge" ADD CONSTRAINT "ProductBadge_badgeId_fkey" FOREIGN KEY ("badgeId") REFERENCES "BadgeDef"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductInterest" ADD CONSTRAINT "ProductInterest_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReview" ADD CONSTRAINT "ProductReview_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReview" ADD CONSTRAINT "ProductReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReviewImage" ADD CONSTRAINT "ProductReviewImage_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "ProductReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductQuestion" ADD CONSTRAINT "ProductQuestion_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductQuestion" ADD CONSTRAINT "ProductQuestion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductQuestionAnswer" ADD CONSTRAINT "ProductQuestionAnswer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "ProductQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WishlistItem" ADD CONSTRAINT "WishlistItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WishlistItem" ADD CONSTRAINT "WishlistItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedCartItem" ADD CONSTRAINT "SavedCartItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedCartItem" ADD CONSTRAINT "SavedCartItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttributeOption" ADD CONSTRAINT "AttributeOption_definitionId_fkey" FOREIGN KEY ("definitionId") REFERENCES "AttributeDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Metaobject" ADD CONSTRAINT "Metaobject_definitionId_fkey" FOREIGN KEY ("definitionId") REFERENCES "MetaobjectDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductMetaobjectLink" ADD CONSTRAINT "ProductMetaobjectLink_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductMetaobjectLink" ADD CONSTRAINT "ProductMetaobjectLink_metaobjectId_fkey" FOREIGN KEY ("metaobjectId") REFERENCES "Metaobject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductAttribute" ADD CONSTRAINT "ProductAttribute_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductAttribute" ADD CONSTRAINT "ProductAttribute_definitionId_fkey" FOREIGN KEY ("definitionId") REFERENCES "AttributeDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductAttributeValue" ADD CONSTRAINT "ProductAttributeValue_attributeId_fkey" FOREIGN KEY ("attributeId") REFERENCES "ProductAttribute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockLevel" ADD CONSTRAINT "StockLevel_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockLevel" ADD CONSTRAINT "StockLevel_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryAdjustment" ADD CONSTRAINT "InventoryAdjustment_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryAdjustment" ADD CONSTRAINT "InventoryAdjustment_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InwardReceipt" ADD CONSTRAINT "InwardReceipt_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InwardReceipt" ADD CONSTRAINT "InwardReceipt_supportTicketId_fkey" FOREIGN KEY ("supportTicketId") REFERENCES "SupportTicket"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InwardReceipt" ADD CONSTRAINT "InwardReceipt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InwardLine" ADD CONSTRAINT "InwardLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "InwardReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InwardLine" ADD CONSTRAINT "InwardLine_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InwardLine" ADD CONSTRAINT "InwardLine_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_fulfillmentPackId_fkey" FOREIGN KEY ("fulfillmentPackId") REFERENCES "FulfillmentPack"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FulfillmentPack" ADD CONSTRAINT "FulfillmentPack_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FulfillmentPack" ADD CONSTRAINT "FulfillmentPack_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackLine" ADD CONSTRAINT "PackLine_packId_fkey" FOREIGN KEY ("packId") REFERENCES "FulfillmentPack"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackLine" ADD CONSTRAINT "PackLine_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShipmentScan" ADD CONSTRAINT "ShipmentScan_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliverySimulationRun" ADD CONSTRAINT "DeliverySimulationRun_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliverySimulationRun" ADD CONSTRAINT "DeliverySimulationRun_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarehouseReassignment" ADD CONSTRAINT "WarehouseReassignment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarehouseReassignment" ADD CONSTRAINT "WarehouseReassignment_fromWarehouseId_fkey" FOREIGN KEY ("fromWarehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarehouseReassignment" ADD CONSTRAINT "WarehouseReassignment_toWarehouseId_fkey" FOREIGN KEY ("toWarehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_fulfillmentWarehouseId_fkey" FOREIGN KEY ("fulfillmentWarehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketDeliverySettings" ADD CONSTRAINT "MarketDeliverySettings_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketCommercePolicy" ADD CONSTRAINT "MarketCommercePolicy_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketPricingSettings" ADD CONSTRAINT "MarketPricingSettings_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductMarketPrice" ADD CONSTRAINT "ProductMarketPrice_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductMarketPrice" ADD CONSTRAINT "ProductMarketPrice_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShippingProfile" ADD CONSTRAINT "ShippingProfile_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShippingZone" ADD CONSTRAINT "ShippingZone_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ShippingProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShippingRate" ADD CONSTRAINT "ShippingRate_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "ShippingZone"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketTaxSettings" ADD CONSTRAINT "MarketTaxSettings_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderStatusEvent" ADD CONSTRAINT "OrderStatusEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_fulfillmentWarehouseId_fkey" FOREIGN KEY ("fulfillmentWarehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FulfillmentSession" ADD CONSTRAINT "FulfillmentSession_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FulfillmentSession" ADD CONSTRAINT "FulfillmentSession_packId_fkey" FOREIGN KEY ("packId") REFERENCES "FulfillmentPack"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FulfillmentLineProgress" ADD CONSTRAINT "FulfillmentLineProgress_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "FulfillmentSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Coupon" ADD CONSTRAINT "Coupon_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_relatedReturnId_fkey" FOREIGN KEY ("relatedReturnId") REFERENCES "SupportTicket"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicketMessage" ADD CONSTRAINT "SupportTicketMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicketMessage" ADD CONSTRAINT "SupportTicketMessage_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementDelivery" ADD CONSTRAINT "AnnouncementDelivery_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "AnnouncementCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementDelivery" ADD CONSTRAINT "AnnouncementDelivery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashLedgerEntry" ADD CONSTRAINT "CashLedgerEntry_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashLedgerEntry" ADD CONSTRAINT "CashLedgerEntry_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_supportTicketId_fkey" FOREIGN KEY ("supportTicketId") REFERENCES "SupportTicket"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GatewaySettlement" ADD CONSTRAINT "GatewaySettlement_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreSettings" ADD CONSTRAINT "StoreSettings_backupMarketId_fkey" FOREIGN KEY ("backupMarketId") REFERENCES "Market"("id") ON DELETE SET NULL ON UPDATE CASCADE;

