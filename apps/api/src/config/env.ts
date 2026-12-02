import { z } from 'zod';

const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v : undefined));

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(4000),
    CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:8081'),
    PUBLIC_WEB_URL: z.string().default('http://localhost:3000'),

    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().default('redis://localhost:6379'),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),

    NOTIFICATION_TRANSPORT: z.enum(['log']).default('log'),
    NOTIFICATIONS_INLINE: z
      .string()
      .default('false')
      .transform((v) => v === 'true'),

    /** Test-only switch; refused in production. */
    RATE_LIMIT_DISABLED: z
      .string()
      .default('false')
      .transform((v) => v === 'true'),

    S3_ENDPOINT: optional,
    S3_REGION: z.string().default('auto'),
    S3_BUCKET: optional,
    S3_ACCESS_KEY_ID: optional,
    S3_SECRET_ACCESS_KEY: optional,
    S3_PUBLIC_BASE_URL: optional,

    STRIPE_SECRET_KEY: optional,
    STRIPE_WEBHOOK_SECRET: optional,
    TELEBIRR_APP_ID: optional,
    TELEBIRR_APP_KEY: optional,
    TELEBIRR_MERCHANT_CODE: optional,
    TELEBIRR_PRIVATE_KEY_PEM: optional,
    TELEBIRR_PUBLIC_KEY_PEM: optional,
    TELEBIRR_API_BASE: optional,
    CBE_BIRR_MERCHANT_ID: optional,
    CBE_BIRR_API_KEY: optional,
    CBE_BIRR_WEBHOOK_SECRET: optional,
    CBE_BIRR_API_BASE: optional,
    MANUAL_PAYMENT_INSTRUCTIONS: z
      .string()
      .default('Pay by bank transfer and quote the payment reference. A finance administrator will confirm receipt.'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.RATE_LIMIT_DISABLED) {
      ctx.addIssue({ code: 'custom', path: ['RATE_LIMIT_DISABLED'], message: 'Rate limiting cannot be disabled in production.' });
    }
    if (env.NODE_ENV === 'production' && env.NOTIFICATION_TRANSPORT === 'log') {
      ctx.addIssue({
        code: 'custom',
        path: ['NOTIFICATION_TRANSPORT'],
        message: 'The "log" transport is for development only; configure a real email/SMS transport for production.',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');
