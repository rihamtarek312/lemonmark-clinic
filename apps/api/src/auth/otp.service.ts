import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { REDIS } from '../common/redis.module';
import { AppError } from '../common/errors';
import { env } from '../config/env';
import { SmsProvider } from '../notifications/providers';

const OTP_TTL_SECONDS = 300;
const MAX_VERIFY_ATTEMPTS = 5;
const MAX_SENDS_PER_PHONE_PER_HOUR = 5;
const MAX_SENDS_PER_IP_PER_HOUR = 20;
const RESEND_COOLDOWN_SECONDS = 45;

@Injectable()
export class OtpService {
  constructor(@Inject(REDIS) private readonly redis: Redis, private readonly sms: SmsProvider) {}

  private hash(phone: string, code: string) {
    return createHmac('sha256', env().OTP_PEPPER).update(`${phone}:${code}`).digest();
  }

  private async bump(key: string, ttl: number): Promise<number> {
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, ttl);
    return n;
  }

  async request(phone: string, ip: string): Promise<{ expiresIn: number }> {
    if (!this.sms.available) throw new AppError('OTP_UNAVAILABLE', 'SMS provider is not configured', 503);
    if (await this.redis.exists(`otp:cooldown:${phone}`)) throw new AppError('OTP_COOLDOWN', 'Please wait before requesting another code', 429);
    if ((await this.bump(`otp:rate:phone:${phone}`, 3600)) > MAX_SENDS_PER_PHONE_PER_HOUR)
      throw new AppError('RATE_LIMITED', 'Too many codes requested', 429);
    if ((await this.bump(`otp:rate:ip:${ip}`, 3600)) > MAX_SENDS_PER_IP_PER_HOUR)
      throw new AppError('RATE_LIMITED', 'Too many codes requested', 429);

    const code = env().DEMO_FIXED_OTP ?? String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.redis
      .multi()
      .set(`otp:code:${phone}`, this.hash(phone, code).toString('hex'), 'EX', OTP_TTL_SECONDS)
      .del(`otp:attempts:${phone}`)
      .set(`otp:cooldown:${phone}`, '1', 'EX', RESEND_COOLDOWN_SECONDS)
      .exec();
    await this.sms.send(phone, `Your verification code is ${code}. It expires in 5 minutes. Do not share it.`);
    return { expiresIn: OTP_TTL_SECONDS };
  }

  async verify(phone: string, code: string): Promise<void> {
    const attempts = await this.bump(`otp:attempts:${phone}`, OTP_TTL_SECONDS);
    if (attempts > MAX_VERIFY_ATTEMPTS) {
      await this.redis.del(`otp:code:${phone}`);
      throw new AppError('RATE_LIMITED', 'Too many attempts', 429);
    }
    const stored = await this.redis.get(`otp:code:${phone}`);
    if (!stored) throw new AppError('OTP_INVALID', 'Code is invalid or expired', 401);
    const a = Buffer.from(stored, 'hex');
    const b = this.hash(phone, code);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new AppError('OTP_INVALID', 'Code is invalid or expired', 401);
    await this.redis.del(`otp:code:${phone}`, `otp:attempts:${phone}`);
  }
}
