import { applyDecorators } from '@nestjs/common';
import { ApiBody, ApiQuery } from '@nestjs/swagger';
import { z } from 'zod';

type JsonSchema = Record<string, unknown> & { properties?: Record<string, Record<string, unknown>>; required?: string[] };

function toOpenApi(schema: z.ZodType, io: 'input' | 'output' = 'input'): JsonSchema {
  const json = z.toJSONSchema(schema, { io, unrepresentable: 'any' }) as JsonSchema;
  delete json.$schema;
  return json;
}

/** Documents a Zod-validated request body in Swagger. */
export function ApiZodBody(schema: z.ZodType) {
  return ApiBody({ schema: toOpenApi(schema) as never });
}

/** Documents each field of a Zod-validated query object in Swagger. */
export function ApiZodQuery(schema: z.ZodType) {
  const json = toOpenApi(schema);
  const required = new Set(json.required ?? []);
  return applyDecorators(
    ...Object.entries(json.properties ?? {}).map(([name, prop]) =>
      ApiQuery({ name, required: required.has(name), schema: prop as never }),
    ),
  );
}
