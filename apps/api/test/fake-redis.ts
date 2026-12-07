/** Birim testleri için küçük bellek içi Redis taklidi (yalnızca kullanılan komutlar; süre dolmaz). */
export class FakeRedis {
  readonly strings = new Map<string, string>();
  readonly hashes = new Map<string, Record<string, string>>();
  readonly ttls = new Map<string, number>();

  async set(key: string, value: string, ...args: (string | number)[]) {
    if (args.includes('NX') && this.strings.has(key)) return null;
    this.strings.set(key, value);
    const ex = args.indexOf('EX');
    if (ex >= 0) this.ttls.set(key, Number(args[ex + 1]));
    return 'OK';
  }
  async get(key: string) {
    return this.strings.get(key) ?? null;
  }
  async ttl(key: string) {
    return this.ttls.get(key) ?? -2;
  }
  async incr(key: string) {
    const next = Number(this.strings.get(key) ?? '0') + 1;
    this.strings.set(key, String(next));
    return next;
  }
  async expire(key: string, seconds: number) {
    this.ttls.set(key, seconds);
    return 1;
  }
  async del(...keys: string[]) {
    let n = 0;
    for (const key of keys) {
      if (this.strings.delete(key) || this.hashes.delete(key)) n += 1;
      this.ttls.delete(key);
    }
    return n;
  }
  async hset(key: string, values: Record<string, string>) {
    this.hashes.set(key, { ...this.hashes.get(key), ...values });
    return Object.keys(values).length;
  }
  async hgetall(key: string) {
    return { ...this.hashes.get(key) };
  }
  async hincrby(key: string, field: string, by: number) {
    const hash = this.hashes.get(key) ?? {};
    const next = Number(hash[field] ?? '0') + by;
    this.hashes.set(key, { ...hash, [field]: String(next) });
    return next;
  }
  multi() {
    const ops: (() => Promise<unknown>)[] = [];
    const chain = {
      del: (...k: string[]) => (ops.push(() => this.del(...k)), chain),
      hset: (k: string, v: Record<string, string>) => (ops.push(() => this.hset(k, v)), chain),
      expire: (k: string, s: number) => (ops.push(() => this.expire(k, s)), chain),
      exec: async () => {
        const results = [];
        for (const op of ops) results.push([null, await op()]);
        return results;
      },
    };
    return chain;
  }
}

export function fakeRedisService(client = new FakeRedis()) {
  return { client, service: { ready: async () => client } };
}
