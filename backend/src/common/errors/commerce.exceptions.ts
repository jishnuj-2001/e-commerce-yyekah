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
