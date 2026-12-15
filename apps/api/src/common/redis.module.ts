import { Global, Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { env } from '../config/env';

export const REDIS = Symbol('REDIS');

@Injectable()
class RedisCloser implements OnModuleDestroy {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}
  async onModuleDestroy() {
    await this.redis.quit().catch(() => undefined);
  }
}

@Global()
@Module({
  providers: [
    { provide: REDIS, useFactory: () => new Redis(env().REDIS_URL, { maxRetriesPerRequest: 3, lazyConnect: false, family: 0 }) },
    RedisCloser,
  ],
  exports: [REDIS],
})
export class RedisModule {}
