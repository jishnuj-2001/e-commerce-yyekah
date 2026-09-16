# Failure playbooks

Staff actions when money, stock, or shipping fails.

## Payment captured, order stuck

1. Open Orders → find by Razorpay payment id or order number.
2. If unpaid status but money taken: Finance → reconcile / confirm payment.
3. If paid but not fulfilling: start pick-pack or cancel + refund via Finance.

## Stock gone mid-pick

1. Use Fail pack on the fulfillment desk with a clear reason.
2. Auto-created refund ticket → Finance approves refund.
3. Do not force-ship empty lines.

## Delhivery AWB / pickup fail

1. Retry waybill from order detail after fixing warehouse/address.
2. If courier outage: Settings → General → pause AWB (`awbPaused`).
3. Enter tracking manually only when carrier confirms.

## Email / OTP outage

1. Settings → Notifications → pause outbound if SES is degraded.
2. Show storefront announcement from Settings → General.

## Store emergency

1. Settings → General → maintenance mode (blocks storefront browsing).
2. Or `checkoutPaused` only (browsing OK, pay blocked).
