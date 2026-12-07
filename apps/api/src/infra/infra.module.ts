import { Global, Module } from '@nestjs/common';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { DatabaseRouter } from './database-router.js';
import { RedisService } from './redis.service.js';

@Global()
@Module({
  providers: [DatabaseRouter, RedisService, PiiCrypto],
  exports: [DatabaseRouter, RedisService, PiiCrypto],
})
export class InfraModule {}
