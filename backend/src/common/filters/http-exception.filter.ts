import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const raw = exception instanceof HttpException ? exception.getResponse() : 'Internal server error';
    const message =
      typeof raw === 'string'
        ? raw
        : typeof raw === 'object' && raw !== null && 'message' in raw
          ? (raw as { message: unknown }).message
          : 'Request failed';

    if (status >= 500) {
      this.logger.error(
        JSON.stringify({
          level: 'error',
          method: req.method,
          path: req.originalUrl,
          status,
          error: exception instanceof Error ? exception.message : String(exception),
        }),
      );
    }

    res.status(status).json({
      ok: false,
      statusCode: status,
      error: message,
      path: req.originalUrl,
      timestamp: new Date().toISOString(),
    });
  }
}
