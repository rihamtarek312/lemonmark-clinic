import { applyDecorators, ArgumentMetadata, BadRequestException, Body, PipeTransform, Query } from '@nestjs/common';
import { ApiBody, ApiQuery } from '@nestjs/swagger';
import { z } from 'zod/v4';

class ZodPipe<T extends z.ZodType> implements PipeTransform {
  constructor(private readonly schema: T) {}
  transform(value: unknown, _meta: ArgumentMetadata): z.infer<T> {
    const r = this.schema.safeParse(value ?? {});
    if (!r.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Request validation failed',
        details: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    return r.data;
  }
}

/** Validated request body; the zod schema is also published in OpenAPI. */
export const ZBody = (schema: z.ZodType) => Body(new ZodPipe(schema));
export const ZQuery = (schema: z.ZodType) => Query(new ZodPipe(schema));

export const ApiZodBody = (schema: z.ZodType) =>
  applyDecorators(ApiBody({ schema: z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as any }));

export const ApiZodQuery = (schema: z.ZodObject<any>) =>
  applyDecorators(
    ...Object.entries(schema.shape).map(([name, s]) =>
      ApiQuery({ name, required: !(s as z.ZodType).safeParse(undefined).success, schema: z.toJSONSchema(s as z.ZodType, { io: 'input', unrepresentable: 'any' }) as any }),
    ),
  );

// Common field schemas
export const zUuid = z.string().uuid();
export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
export const zTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:mm');
/** Mobile numbers normalised to E.164. Egyptian: 01xxxxxxxxx / +201xxxxxxxxx; others: +<country><number> or 00<country><number>. */
export const zPhone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .transform((v) => (v.startsWith('00') ? `+${v.slice(2)}` : v))
  .transform((v) => (v.startsWith('0') ? `+2${v}` : v.startsWith('20') ? `+${v}` : v))
  // Egyptian mobiles (local or +20) or any other international number in E.164 form (e.g. Libya +218).
  .pipe(z.string().regex(/^(\+20(10|11|12|15)\d{8}|\+(?!20)[1-9]\d{7,14})$/, 'Expected a mobile number (Egyptian, or international starting with +)'));
