import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

/** Domain error with a stable machine-readable code that clients can translate. */
export class AppError extends HttpException {
  constructor(
    public readonly code: string,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    public readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }
}

export const NotFound = (what: string) => new AppError('NOT_FOUND', `${what} not found`, HttpStatus.NOT_FOUND);
export const Forbidden = (msg = 'Not allowed') => new AppError('FORBIDDEN', msg, HttpStatus.FORBIDDEN);
export const Conflict = (code: string, msg: string) => new AppError(code, msg, HttpStatus.CONFLICT);

/** Uniform error envelope: { error: { code, message, details? } }. Never leaks stack traces or SQL. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    if (!res || typeof res.status !== 'function') return; // non-HTTP context (ws) handled elsewhere

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse() as any;
      const code = body?.code ?? (status === 401 ? 'UNAUTHORIZED' : status === 403 ? 'FORBIDDEN' : status === 404 ? 'NOT_FOUND' : status === 429 ? 'RATE_LIMITED' : 'BAD_REQUEST');
      const message = body?.message ?? exception.message;
      res.status(status).json({ error: { code, message, details: body?.details } });
      return;
    }
    // Log only the error class and message — request bodies may contain personal data.
    const err = exception as Error;
    this.logger.error(`${err?.name}: ${err?.message?.split('\n')[0]}`);
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Internal server error' } });
  }
}

/** Detects PostgreSQL exclusion-constraint violations (double booking) through the Prisma driver adapter. */
export function isExclusionViolation(e: unknown, constraint?: string): boolean {
  const seen = new Set<unknown>();
  const walk = (x: any): boolean => {
    if (!x || typeof x !== 'object' || seen.has(x)) return false;
    seen.add(x);
    if (x.code === '23P01' || x.originalCode === '23P01') return true;
    if (typeof x.message === 'string' && x.message.includes('23P01')) return true;
    if (constraint && typeof x.message === 'string' && x.message.includes(constraint)) return true;
    return walk(x.cause) || walk(x.meta) || walk(x.driverAdapterError);
  };
  return walk(e);
}

export function isUniqueViolation(e: unknown): boolean {
  const x = e as any;
  return x?.code === 'P2002' || x?.code === '23505' || x?.cause?.originalCode === '23505' || x?.meta?.driverAdapterError?.cause?.originalCode === '23505';
}
