import { MARKETS, type Market } from '@argus/types';
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { ENV, perMarket, type Env } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

export type Database = PrismaClient;

/**
 * Her marketin kendi veritabanı vardır (ADR-0005). Market başına bir Prisma istemcisi (bir
 * bağlantı havuzu) tutar. Bağlantı ilk sorguda açılır; böylece bir veritabanı geçici olarak
 * kapalıyken de API ayağa kalkar ve `/health/ready` bunu raporlar.
 *
 * Kural: bir işlem (transaction) asla iki marketin veritabanını birleştirmez.
 */
@Injectable()
export class DatabaseRouter implements OnModuleDestroy {
  private readonly clients: ReadonlyMap<Market, PrismaClient>;

  constructor(@Inject(ENV) env: Env) {
    this.clients = new Map(
      MARKETS.map((market) => [
        market,
        new PrismaClient({
          adapter: new PrismaPg({ connectionString: perMarket(env, 'DATABASE_URL', market) }),
        }),
      ]),
    );
  }

  /** Marketin veritabanı. */
  db(market: Market): Database {
    const client = this.clients.get(market);
    if (!client) throw new Error(`Bilinmeyen market: ${market}`);
    return client;
  }

  /** İstenen market önce gelecek şekilde tüm marketler (giriş, benzersizlik araması için). */
  marketsStartingWith(first: Market): Market[] {
    return [first, ...MARKETS.filter((m) => m !== first)];
  }

  async ping(market: Market): Promise<void> {
    await this.db(market).$queryRaw`SELECT 1`;
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.clients.values()].map((client) => client.$disconnect()));
  }
}
