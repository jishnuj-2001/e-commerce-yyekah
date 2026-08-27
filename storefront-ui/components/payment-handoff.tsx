"use client";

import { PostPaymentShell } from "@/components/checkout-stepper";
import PaymentBridge from "@/components/payment-bridge";

/** Same layout as /payment/processing — shown while leaving Razorpay. */
export default function PaymentHandoff({ orderNumber }: { orderNumber?: string }) {
  return (
    <PostPaymentShell step={2}>
      <PaymentBridge
        stage="pending"
        orderId={orderNumber}
        subOverride="Taking you to order status…"
      />
    </PostPaymentShell>
  );
}
