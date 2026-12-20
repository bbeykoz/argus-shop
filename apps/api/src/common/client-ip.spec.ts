import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { edgeClientIp } from './client-ip.js';

function run(headers: Record<string, string | string[]>) {
  const request = { headers, ip: '172.18.0.5', ips: [] as string[] } as unknown as Request;
  const next = vi.fn() as NextFunction;
  edgeClientIp('cf-connecting-ip')(request, {} as Response, next);
  expect(next).toHaveBeenCalledOnce();
  return request;
}

describe('edgeClientIp', () => {
  it('başlıktaki IPv4 ve IPv6 değerini istemci IP’si yapar', () => {
    expect(run({ 'cf-connecting-ip': '203.0.113.7' })).toMatchObject({
      ip: '203.0.113.7',
      ips: ['203.0.113.7'],
    });
    expect(run({ 'cf-connecting-ip': ' 2001:db8::1 ' }).ip).toBe('2001:db8::1');
  });

  it('başlık yok, liste veya geçersizse trust proxy sonucu kalır', () => {
    expect(run({}).ip).toBe('172.18.0.5');
    expect(run({ 'cf-connecting-ip': '1.2.3.4, 5.6.7.8' }).ip).toBe('172.18.0.5');
    expect(run({ 'cf-connecting-ip': ['1.2.3.4'] }).ip).toBe('172.18.0.5');
    expect(run({ 'cf-connecting-ip': 'yerel' }).ips).toEqual([]);
  });
});
