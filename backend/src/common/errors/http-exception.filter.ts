import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        res.status(status).json({
          statusCode: status,
          message: body,
          code: status >= 500 ? 'INTERNAL' : 'HTTP_ERROR',
        });
        return;
      }
      const obj = body as Record<string, unknown>;
      res.status(status).json({
        ...obj,
        statusCode: obj.statusCode ?? status,
        message: obj.message ?? exception.message,
        code: obj.code ?? (status >= 500 ? 'INTERNAL' : 'HTTP_ERROR'),
      });
      return;
    }

    const message =
      exception instanceof Error ? exception.message : 'Unexpected error';
    this.logger.error(
      message,
      exception instanceof Error ? exception.stack : undefined,
    );
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Something went wrong',
      code: 'INTERNAL',
    });
  }
}
