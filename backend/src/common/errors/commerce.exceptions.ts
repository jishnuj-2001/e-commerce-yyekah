import { HttpException, HttpStatus } from '@nestjs/common';

export class InsufficientStockException extends HttpException {
  constructor(params: { sku: string; need: number; available: number }) {
    super(
      {
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        code: 'INSUFFICIENT_STOCK',
        message: `Insufficient stock for SKU ${params.sku} at warehouse (need ${params.need}, available ${params.available})`,
        sku: params.sku,
        need: params.need,
        available: params.available,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class FulfillmentUnavailableException extends HttpException {
  constructor(params: {
    message?: string;
    unavailable?: unknown[];
    code?: string;
  }) {
    super(
      {
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        code: params.code || 'FULFILLMENT_UNAVAILABLE',
        message:
          params.message ||
          'Some items cannot be delivered — adjust your bag',
        unavailable: params.unavailable ?? [],
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export type RefundErrorCode =
  | 'REFUND_NOT_FOUND'
  | 'REFUND_NOT_ELIGIBLE'
  | 'REFUND_ALREADY_PAID'
  | 'REFUND_IN_PROGRESS'
  | 'REFUND_NOTHING_LEFT'
  | 'REFUND_NO_PAYMENT_ID'
  | 'REFUND_RAZORPAY_NOT_CONFIGURED'
  | 'REFUND_RAZORPAY_FAILED'
  | 'REFUND_BOOKS_FAILED';

/** Finance approve-refund — structured errors for Console. */
export class RefundOperationException extends HttpException {
  constructor(params: {
    code: RefundErrorCode;
    message: string;
    detail?: string;
    razorpayRefundId?: string;
    retryable?: boolean;
  }) {
    super(
      {
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        code: params.code,
        message: params.message,
        detail: params.detail,
        razorpayRefundId: params.razorpayRefundId,
        retryable: params.retryable ?? true,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}
