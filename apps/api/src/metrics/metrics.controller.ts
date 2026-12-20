import { createHash, timingSafeEqual } from 'node:crypto';
import { Controller, Get, HttpStatus, Inject, Req, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { Public } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { ENV, type Env } from '../config/env.js';
import { MetricsService } from './metrics.service.js';

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Metrik toplama ucu `/metrics` (ADR-0077). `METRICS_TOKEN` doluysa `Authorization: Bearer`
 * ile; boşsa üretimde kapalı (404), geliştirmede açık. Uç ayrıca iç ağda tutulmalı (vekil
 * dışarıya açmaz).
 */
@Public()
@SkipThrottle()
@Controller('metrics')
export class MetricsController {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly metrics: MetricsService,
  ) {}

  @Get()
  async scrape(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!this.allowed(req.headers.authorization)) {
      throw new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
    }
    res.setHeader('Content-Type', this.metrics.registry.contentType);
    res.send(await this.metrics.registry.metrics());
  }

  private allowed(header: string | undefined): boolean {
    const token = this.env.METRICS_TOKEN;
    if (!token) return this.env.NODE_ENV !== 'production';
    const given = /^Bearer (\S+)$/.exec(header ?? '')?.[1];
    return given !== undefined && timingSafeEqual(digest(given), digest(token));
  }
}
