/**
 * Customer photo uploads (reviews + return tickets).
 * Keep in sync with backend/src/common/http/customer-upload.ts
 *
 * Fashion apps (Amazon, Flipkart, Myntra): ~5 photos, 5–10MB each.
 * Phone JPEGs are often 2–6MB, so a 1.2MB cap rejects real camera shots.
 * Files go to S3 via presign — not as JSON data-URLs.
 */
export const CUSTOMER_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const CUSTOMER_IMAGE_MAX_COUNT = 5;
export const CUSTOMER_IMAGE_MAX_MB = CUSTOMER_IMAGE_MAX_BYTES / (1024 * 1024);

export const CUSTOMER_IMAGE_ACCEPT =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,image/gif,image/*";

export function customerImageMaxLabel() {
  return `JPG, PNG, or WebP · up to ${CUSTOMER_IMAGE_MAX_MB}MB each · ${CUSTOMER_IMAGE_MAX_COUNT} photos`;
}

export function isAllowedCustomerImage(file: File) {
  const type = (file.type || "").toLowerCase();
  if (type.startsWith("image/")) return true;
  const name = file.name.toLowerCase();
  return /\.(jpe?g|png|webp|gif|heic|heif)$/.test(name);
}
