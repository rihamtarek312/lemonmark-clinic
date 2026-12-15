import { z } from 'zod/v4';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(30),
  OTP_PEPPER: z.string().min(16),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  /** console = log OTP/messages to server output (development only); memory = tests; none = disabled */
  SMS_PROVIDER: z.enum(['console', 'memory', 'none']).default('none'),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  ENABLE_SWAGGER: z.coerce.boolean().default(true),
  /** 32-byte key (base64) used to encrypt TOTP secrets at rest. */
  /** 32 bytes as base64, or a random passphrase of at least 32 characters (hashed to 32 bytes). */
  MFA_ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32 || v.length >= 32, 'MFA_ENCRYPTION_KEY must be 32 bytes base64 or a passphrase of 32+ characters'),
  /** Require TOTP for privileged staff. Defaults to on in production. */
  MFA_ENFORCED: z.enum(['true', 'false']).optional(),
  /** Synthetic-data demo only: every phone code is this fixed 6-digit value. Refused in production. */
  DEMO_FIXED_OTP: z.string().regex(/^\d{6}$/).optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${msg}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.SMS_PROVIDER === 'console') {
    throw new Error('SMS_PROVIDER=console is not allowed in production (it prints OTP codes to logs)');
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.MFA_ENFORCED === 'false') {
    throw new Error('MFA_ENFORCED=false is not allowed in production');
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.DEMO_FIXED_OTP) {
    throw new Error('DEMO_FIXED_OTP is not allowed in production');
  }
  cached = parsed.data;
  return cached;
}

/** For tests that change env between app instances. */
export function resetEnvCache() {
  cached = null;
}

export const mfaEnforced = () => {
  const e = env();
  return e.MFA_ENFORCED ? e.MFA_ENFORCED === 'true' : e.NODE_ENV === 'production';
};
