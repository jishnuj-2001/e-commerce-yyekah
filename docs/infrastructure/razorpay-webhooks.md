# Razorpay webhooks (Test Mode)

YYEKAH uses **Checkout.js** (not Payment Links):

1. Backend creates a Razorpay Order (`orders.create`)
2. Storefront opens Checkout modal
3. Client may call `POST /api/payments/confirm` for faster UX after Checkout success
4. Webhook `payment.captured` / `order.paid` marks the order `PAID` (idempotent)

**Source of truth:** the Razorpay webhook is authoritative for payment state. Browser confirm is UX-only — it can speed up the thank-you page, but orders must still reach `PAID` via the webhook (or a confirm that mirrors the same `markPaid` path). Do not treat client-side Checkout success alone as fulfillment.

Webhook handling is idempotent via `ProcessedWebhookEvent` (`event:paymentId`). Duplicate deliveries return `{ ok: true, duplicate: true }`. `payment.failed` lightly cancels `PENDING_PAYMENT` when possible without failing the webhook response.

Endpoint: `POST /api/webhooks/razorpay`  
Requires raw body + header `X-Razorpay-Signature` (Nest `rawBody: true` in `main.ts`).

**Dev (custom domain):** `https://api.dev.yyekah.com/api/webhooks/razorpay`  
Do not leave the webhook on the CloudFront default host (`*.cloudfront.net`) after DNS is live. **Deploy · Dev** runs `scripts/sync-razorpay-webhook.mjs` against that URL.

## Local with ngrok

```bash
# API on :4000
ngrok http 4000
```

1. Razorpay Dashboard → **Test Mode** → **Account & Settings** → **Webhooks**
2. URL: `https://<your-ngrok-host>/api/webhooks/razorpay`
3. Events: `payment.captured`, `order.paid`, `payment.failed` (optional)
4. Copy the webhook secret → `backend/.env`:

```
RAZORPAY_WEBHOOK_SECRET=whsec_...
```

5. Restart the API. Complete a test payment; order should reach `PAID` even if confirm is delayed or skipped.

Without the secret, signature verify fails and the webhook returns 400.

## nginx (deploy sample)

See [`../infrastructure/nginx/yyekah-api.conf.example`](../../infrastructure/nginx/yyekah-api.conf.example).

Critical: do **not** rewrite or buffer-transform the body. Forward `X-Razorpay-Signature` unchanged.

## Verify signature fail

Send any POST without a valid HMAC → expect `400` Invalid signature.
