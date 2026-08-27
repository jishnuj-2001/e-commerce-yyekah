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
