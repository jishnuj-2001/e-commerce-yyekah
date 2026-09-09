/** Customer photo uploads (reviews + return tickets). Keep in sync with storefront-ui/lib/customer-upload.ts */

/** Phone photos are typically 2–6MB. 1.2MB (old data-URL cap) rejects most camera shots. */
export const CUSTOMER_IMAGE_MAX_BYTES = 8 * 1024 * 1024;

/** Amazon/Flipkart/Myntra typically allow 5 review photos. */
export const CUSTOMER_IMAGE_MAX_COUNT = 5;

export const CUSTOMER_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);
